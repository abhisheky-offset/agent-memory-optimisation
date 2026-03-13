import { Injectable, Inject, Logger } from '@nestjs/common';
import Redis from 'ioredis';
import { v4 as uuid } from 'uuid';
import { REDIS_CLIENT } from '../redis/redis.module';
import { AgentSessionService } from '../agent-session/agent-session.service';
import {
  ExecutionStrategy,
  OrchestrationStatus,
  OrchestrationPlan,
  SubTask,
  AgentRole,
} from './interfaces/multi-agent.interface';

const ORCHESTRATION_PREFIX = 'orch:';
const ORCHESTRATION_TTL = 60 * 60 * 24; // 24 hours

@Injectable()
export class OrchestratorService {
  private readonly logger = new Logger(OrchestratorService.name);

  constructor(
    @Inject(REDIS_CLIENT)
    private readonly redis: Redis,
    private readonly sessionService: AgentSessionService,
  ) {}

  /**
   * Create an orchestration plan that coordinates multiple agent sessions.
   */
  async createPlan(
    parentSessionId: string,
    goal: string,
    agents: AgentRole[],
    tasks: Array<{ agent_id: string; goal: string; dependencies?: string[] }>,
    strategy: ExecutionStrategy = ExecutionStrategy.SEQUENTIAL,
  ): Promise<OrchestrationPlan> {
    // Verify parent session exists
    await this.sessionService.findOne(parentSessionId);

    const plan: OrchestrationPlan = {
      id: uuid(),
      parent_session_id: parentSessionId,
      strategy,
      goal,
      sub_tasks: tasks.map((t) => ({
        id: uuid(),
        agent_id: t.agent_id,
        goal: t.goal,
        dependencies: t.dependencies ?? [],
        status: 'pending',
      })),
      status: OrchestrationStatus.PENDING,
      created_at: new Date(),
    };

    // Store plan in Redis
    await this.redis.set(
      `${ORCHESTRATION_PREFIX}${plan.id}`,
      JSON.stringify(plan),
      'EX',
      ORCHESTRATION_TTL,
    );

    // Store agent registry
    await this.redis.set(
      `${ORCHESTRATION_PREFIX}${plan.id}:agents`,
      JSON.stringify(agents),
      'EX',
      ORCHESTRATION_TTL,
    );

    // Link plan to parent session state
    await this.sessionService.updateState(parentSessionId, {
      orchestration_plan_id: plan.id,
    });

    this.logger.log(
      `Orchestration plan created: ${plan.id} with ${tasks.length} sub-tasks [${strategy}]`,
    );

    return plan;
  }

  /**
   * Execute the orchestration plan based on its strategy.
   */
  async execute(planId: string): Promise<OrchestrationPlan> {
    const plan = await this.getPlan(planId);
    plan.status = OrchestrationStatus.RUNNING;
    await this.savePlan(plan);

    try {
      switch (plan.strategy) {
        case ExecutionStrategy.PARALLEL:
          await this.executeParallel(plan);
          break;
        case ExecutionStrategy.SEQUENTIAL:
          await this.executeSequential(plan);
          break;
        case ExecutionStrategy.PIPELINE:
          await this.executePipeline(plan);
          break;
      }

      // Determine final status
      const allCompleted = plan.sub_tasks.every((t) => t.status === 'completed');
      const anyFailed = plan.sub_tasks.some((t) => t.status === 'failed');

      plan.status = allCompleted
        ? OrchestrationStatus.COMPLETED
        : anyFailed
          ? OrchestrationStatus.PARTIAL
          : OrchestrationStatus.COMPLETED;

      plan.completed_at = new Date();
      await this.savePlan(plan);

      return plan;
    } catch (error) {
      plan.status = OrchestrationStatus.FAILED;
      plan.completed_at = new Date();
      await this.savePlan(plan);
      throw error;
    }
  }

  /**
   * Get the current state of an orchestration plan.
   */
  async getPlan(planId: string): Promise<OrchestrationPlan> {
    const raw = await this.redis.get(`${ORCHESTRATION_PREFIX}${planId}`);
    if (!raw) throw new Error(`Orchestration plan ${planId} not found`);
    return JSON.parse(raw);
  }

  /**
   * Get registered agents for a plan.
   */
  async getAgents(planId: string): Promise<AgentRole[]> {
    const raw = await this.redis.get(`${ORCHESTRATION_PREFIX}${planId}:agents`);
    if (!raw) return [];
    return JSON.parse(raw);
  }

  /**
   * Get ready-to-run tasks (all dependencies completed).
   */
  getReadyTasks(plan: OrchestrationPlan): SubTask[] {
    return plan.sub_tasks.filter((task) => {
      if (task.status !== 'pending') return false;
      return task.dependencies.every((depId) => {
        const dep = plan.sub_tasks.find((t) => t.id === depId);
        return dep?.status === 'completed';
      });
    });
  }

  /**
   * Update a sub-task's status and result.
   */
  async updateSubTask(
    planId: string,
    taskId: string,
    updates: Partial<Pick<SubTask, 'status' | 'result' | 'error' | 'session_id'>>,
  ): Promise<OrchestrationPlan> {
    const plan = await this.getPlan(planId);
    const task = plan.sub_tasks.find((t) => t.id === taskId);
    if (!task) throw new Error(`Sub-task ${taskId} not found in plan ${planId}`);

    Object.assign(task, updates);
    await this.savePlan(plan);
    return plan;
  }

  // ─── Private execution strategies ─────────────────────────

  private async executeParallel(plan: OrchestrationPlan): Promise<void> {
    const results = await Promise.allSettled(
      plan.sub_tasks.map((task) => this.executeSubTask(plan, task)),
    );

    results.forEach((result, idx) => {
      const task = plan.sub_tasks[idx];
      if (result.status === 'fulfilled') {
        task.status = 'completed';
        task.result = result.value;
      } else {
        task.status = 'failed';
        task.error = result.reason?.message ?? 'Unknown error';
      }
    });
  }

  private async executeSequential(plan: OrchestrationPlan): Promise<void> {
    for (const task of plan.sub_tasks) {
      try {
        const result = await this.executeSubTask(plan, task);
        task.status = 'completed';
        task.result = result;
      } catch (error) {
        task.status = 'failed';
        task.error = error.message;
        // Continue with remaining tasks
      }
      await this.savePlan(plan);
    }
  }

  private async executePipeline(plan: OrchestrationPlan): Promise<void> {
    let previousResult: any = null;

    for (const task of plan.sub_tasks) {
      // Check dependencies are met
      const depsOk = task.dependencies.every((depId) => {
        const dep = plan.sub_tasks.find((t) => t.id === depId);
        return dep?.status === 'completed';
      });

      if (!depsOk) {
        task.status = 'failed';
        task.error = 'Dependency not met';
        continue;
      }

      try {
        const result = await this.executeSubTask(plan, task, previousResult);
        task.status = 'completed';
        task.result = result;
        previousResult = result;
      } catch (error) {
        task.status = 'failed';
        task.error = error.message;
        break; // Pipeline stops on failure
      }
      await this.savePlan(plan);
    }
  }

  private async executeSubTask(
    plan: OrchestrationPlan,
    task: SubTask,
    pipelineInput?: any,
  ): Promise<any> {
    // Create a child agent session for this sub-task
    const childSession = await this.sessionService.create({
      agent_id: task.agent_id,
      plan: [{ action: 'execute', params: { goal: task.goal } }],
      state: {
        parent_plan_id: plan.id,
        parent_session_id: plan.parent_session_id,
        task_id: task.id,
        goal: task.goal,
        pipeline_input: pipelineInput ?? null,
      },
    });

    task.session_id = childSession.id;
    task.status = 'running';
    await this.savePlan(plan);

    this.logger.log(
      `Sub-task ${task.id} started: session=${childSession.id} agent=${task.agent_id}`,
    );

    // Return session info — actual execution happens externally
    return {
      session_id: childSession.id,
      agent_id: task.agent_id,
      goal: task.goal,
    };
  }

  private async savePlan(plan: OrchestrationPlan): Promise<void> {
    await this.redis.set(
      `${ORCHESTRATION_PREFIX}${plan.id}`,
      JSON.stringify(plan),
      'EX',
      ORCHESTRATION_TTL,
    );
  }
}
