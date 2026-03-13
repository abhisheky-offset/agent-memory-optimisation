import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import {
  PlanStepType,
  PlanStepStatus,
  PlanStep,
  ExecutionPlan,
  PlanRequest,
  StepResult,
  ReplanDecision,
} from './plan.interfaces';
import { AgentSessionService } from '../agent-session/agent-session.service';

const PLAN_GENERATION_PROMPT = `You are a planning engine for an AI agent system. Given a user goal and optional context, decompose it into a structured execution plan.

Each step must have:
- "index": step number (starting from 0)
- "type": one of "think", "retrieve", "tool_call", "respond", "validate"
- "description": clear description of what this step does
- "depends_on": array of step indices this step depends on (empty if none)
- "input": object with input parameters for this step
- "expected_output": brief description of what this step should produce

Step types:
- "think": Reason about the problem, analyze information, or make a decision
- "retrieve": Fetch context from memory or external sources
- "tool_call": Execute an external tool or API
- "respond": Generate a response to the user
- "validate": Check/verify output from a previous step

Rules:
- Keep plans concise (max steps as specified, default 6)
- Always end with a "respond" step
- Use "think" steps for complex reasoning
- Use "retrieve" before "respond" when context is needed
- Use "validate" after critical tool calls

Respond ONLY with valid JSON in this format (no markdown, no extra text):
{"steps": [{"index": 0, "type": "...", "description": "...", "depends_on": [], "input": {}, "expected_output": "..."}]}`;

const REPLAN_PROMPT = `You are a re-planning engine for an AI agent system. A step in the execution plan has completed (or failed). Based on the result, decide if the remaining plan needs adjustment.

Current plan and step result will be provided. Decide:
1. Should the plan be modified? (consider: did the step fail? did results change assumptions?)
2. If yes, provide the updated remaining steps.

Respond ONLY with valid JSON (no markdown, no extra text):
{"should_replan": true/false, "reasoning": "...", "updated_steps": [...]}

If should_replan is false, omit updated_steps.`;

@Injectable()
export class PlannerService {
  private readonly logger = new Logger(PlannerService.name);
  private readonly ollamaBaseUrl: string;
  private readonly chatModel: string;

  constructor(
    private readonly sessionService: AgentSessionService,
    private readonly configService: ConfigService,
  ) {
    this.ollamaBaseUrl = this.configService.get<string>(
      'ollama.baseUrl',
      'http://localhost:11434',
    );
    this.chatModel = this.configService.get<string>(
      'ollama.chatModel',
      'llama3.1:latest',
    );
  }

  /**
   * Generate an execution plan for a given goal and store it in the session.
   */
  async generatePlan(
    sessionId: string,
    request: PlanRequest,
  ): Promise<ExecutionPlan> {
    const maxSteps = request.max_steps ?? 6;

    const userPrompt = this.buildPlanPrompt(request, maxSteps);
    const rawSteps = await this.callLLMForPlan(userPrompt);

    const steps: PlanStep[] = rawSteps.map((step, i) => ({
      index: i,
      type: this.validateStepType(step.type),
      description: step.description || `Step ${i}`,
      depends_on: Array.isArray(step.depends_on) ? step.depends_on : [],
      input: step.input || {},
      expected_output: step.expected_output || '',
      status: PlanStepStatus.PENDING,
      output: null,
      error: null,
    }));

    const now = new Date().toISOString();
    const plan: ExecutionPlan = {
      goal: request.goal,
      steps,
      created_at: now,
      updated_at: now,
      replanned_count: 0,
    };

    // Store the plan in the session
    await this.sessionService.updateState(sessionId, { plan });

    this.logger.log(
      `Generated plan with ${steps.length} steps for session ${sessionId}`,
    );

    return plan;
  }

  /**
   * Get the next executable step (all dependencies met, status is PENDING).
   */
  getNextStep(plan: ExecutionPlan): PlanStep | null {
    for (const step of plan.steps) {
      if (step.status !== PlanStepStatus.PENDING) continue;

      const depsCompleted = step.depends_on.every((depIdx) => {
        const dep = plan.steps[depIdx];
        return dep && dep.status === PlanStepStatus.COMPLETED;
      });

      if (depsCompleted) return step;
    }
    return null;
  }

  /**
   * Mark a step as running in the plan.
   */
  async markStepRunning(
    sessionId: string,
    plan: ExecutionPlan,
    stepIndex: number,
  ): Promise<ExecutionPlan> {
    plan.steps[stepIndex].status = PlanStepStatus.RUNNING;
    plan.updated_at = new Date().toISOString();
    await this.sessionService.updateState(sessionId, { plan });
    return plan;
  }

  /**
   * Record a step result and evaluate whether re-planning is needed.
   */
  async completeStep(
    sessionId: string,
    plan: ExecutionPlan,
    result: StepResult,
  ): Promise<{ plan: ExecutionPlan; replanned: boolean }> {
    const step = plan.steps[result.step_index];
    if (!step) {
      throw new Error(`Step ${result.step_index} not found in plan`);
    }

    // Update step status
    step.status = result.success
      ? PlanStepStatus.COMPLETED
      : PlanStepStatus.FAILED;
    step.output = result.output;
    step.error = result.error || null;
    plan.updated_at = new Date().toISOString();

    // Check if re-planning is needed
    let replanned = false;
    if (!result.success) {
      const replanDecision = await this.evaluateReplan(plan, result);
      if (replanDecision.should_replan && replanDecision.updated_steps) {
        plan = this.applyReplan(plan, result.step_index, replanDecision);
        replanned = true;
        this.logger.log(
          `Re-planned after step ${result.step_index} failure: ${replanDecision.reasoning}`,
        );
      }
    }

    // Persist updated plan
    await this.sessionService.updateState(sessionId, { plan });

    return { plan, replanned };
  }

  /**
   * Check if the plan is fully completed.
   */
  isPlanComplete(plan: ExecutionPlan): boolean {
    return plan.steps.every(
      (s) =>
        s.status === PlanStepStatus.COMPLETED ||
        s.status === PlanStepStatus.SKIPPED,
    );
  }

  /**
   * Check if the plan has any failed steps that block progress.
   */
  isPlanBlocked(plan: ExecutionPlan): boolean {
    const hasFailed = plan.steps.some(
      (s) => s.status === PlanStepStatus.FAILED,
    );
    if (!hasFailed) return false;

    // Blocked if no pending steps can be executed
    return this.getNextStep(plan) === null;
  }

  // ─── Private Helpers ─────────────────────────────────────

  private buildPlanPrompt(request: PlanRequest, maxSteps: number): string {
    let prompt = `Goal: ${request.goal}\nMax steps: ${maxSteps}`;

    if (request.context) {
      prompt += `\n\nContext:\n${request.context}`;
    }

    if (request.available_tools?.length) {
      prompt += `\n\nAvailable tools: ${request.available_tools.join(', ')}`;
    }

    return prompt;
  }

  private async callLLMForPlan(
    userPrompt: string,
  ): Promise<Array<Record<string, any>>> {
    try {
      const response = await axios.post(
        `${this.ollamaBaseUrl}/api/chat`,
        {
          model: this.chatModel,
          messages: [
            { role: 'system', content: PLAN_GENERATION_PROMPT },
            { role: 'user', content: userPrompt },
          ],
          stream: false,
          options: { temperature: 0.2 },
        },
        { timeout: 60000 },
      );

      const raw = response.data.message?.content ?? '{}';
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        this.logger.warn('No JSON found in planner response, using fallback');
        return this.fallbackPlan();
      }

      const parsed = JSON.parse(jsonMatch[0]);
      return Array.isArray(parsed.steps) ? parsed.steps : this.fallbackPlan();
    } catch (error) {
      this.logger.error(`Plan generation failed: ${error.message}`);
      return this.fallbackPlan();
    }
  }

  private async evaluateReplan(
    plan: ExecutionPlan,
    result: StepResult,
  ): Promise<ReplanDecision> {
    try {
      const userPrompt = JSON.stringify({
        plan_goal: plan.goal,
        current_steps: plan.steps.map((s) => ({
          index: s.index,
          type: s.type,
          description: s.description,
          status: s.status,
        })),
        failed_step: {
          index: result.step_index,
          error: result.error,
          output: result.output,
        },
        remaining_steps: plan.steps
          .filter((s) => s.status === PlanStepStatus.PENDING)
          .map((s) => ({ index: s.index, type: s.type, description: s.description })),
      });

      const response = await axios.post(
        `${this.ollamaBaseUrl}/api/chat`,
        {
          model: this.chatModel,
          messages: [
            { role: 'system', content: REPLAN_PROMPT },
            { role: 'user', content: userPrompt },
          ],
          stream: false,
          options: { temperature: 0.2 },
        },
        { timeout: 30000 },
      );

      const raw = response.data.message?.content ?? '{}';
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        return { should_replan: false, reasoning: 'Could not parse replan response' };
      }

      const parsed = JSON.parse(jsonMatch[0]);
      return {
        should_replan: Boolean(parsed.should_replan),
        reasoning: String(parsed.reasoning || ''),
        updated_steps: parsed.updated_steps,
      };
    } catch (error) {
      this.logger.error(`Re-plan evaluation failed: ${error.message}`);
      return { should_replan: false, reasoning: 'Re-plan evaluation error' };
    }
  }

  private applyReplan(
    plan: ExecutionPlan,
    failedStepIndex: number,
    decision: ReplanDecision,
  ): ExecutionPlan {
    if (!decision.updated_steps?.length) return plan;

    // Keep completed/failed steps, replace pending ones
    const keptSteps = plan.steps.filter(
      (s) =>
        s.status === PlanStepStatus.COMPLETED ||
        s.status === PlanStepStatus.FAILED ||
        s.status === PlanStepStatus.RUNNING,
    );

    const newStartIndex = keptSteps.length;
    const newSteps: PlanStep[] = decision.updated_steps.map((step, i) => ({
      index: newStartIndex + i,
      type: this.validateStepType(step.type),
      description: step.description || `Re-planned step ${i}`,
      depends_on: Array.isArray(step.depends_on)
        ? step.depends_on.map((d) =>
            typeof d === 'number' && d < newStartIndex ? d : newStartIndex + i - 1,
          )
        : [],
      input: step.input || {},
      expected_output: step.expected_output || '',
      status: PlanStepStatus.PENDING,
      output: null,
      error: null,
    }));

    plan.steps = [...keptSteps, ...newSteps];
    plan.replanned_count += 1;
    plan.updated_at = new Date().toISOString();

    return plan;
  }

  private validateStepType(type: any): PlanStepType {
    const normalized = String(type).toLowerCase().trim();
    if (Object.values(PlanStepType).includes(normalized as PlanStepType)) {
      return normalized as PlanStepType;
    }
    return PlanStepType.THINK;
  }

  private fallbackPlan(): Array<Record<string, any>> {
    return [
      {
        index: 0,
        type: 'think',
        description: 'Analyze the user goal',
        depends_on: [],
        input: {},
        expected_output: 'Understanding of what needs to be done',
      },
      {
        index: 1,
        type: 'retrieve',
        description: 'Retrieve relevant context',
        depends_on: [0],
        input: {},
        expected_output: 'Relevant context from memory',
      },
      {
        index: 2,
        type: 'respond',
        description: 'Generate response based on analysis and context',
        depends_on: [1],
        input: {},
        expected_output: 'Final response to the user',
      },
    ];
  }
}
