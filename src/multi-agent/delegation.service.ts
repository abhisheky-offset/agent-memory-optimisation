import { Injectable, Inject, Logger } from '@nestjs/common';
import Redis from 'ioredis';
import { v4 as uuid } from 'uuid';
import { REDIS_CLIENT } from '../redis/redis.module';
import { AgentSessionService } from '../agent-session/agent-session.service';
import { AgentCommunicationService } from './agent-communication.service';
import {
  DelegationRequest,
  DelegationResult,
} from './interfaces/multi-agent.interface';

const DELEGATION_PREFIX = 'delegation:';
const DELEGATION_TTL = 60 * 60 * 2; // 2 hours
const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes

@Injectable()
export class DelegationService {
  private readonly logger = new Logger(DelegationService.name);

  constructor(
    @Inject(REDIS_CLIENT)
    private readonly redis: Redis,
    private readonly sessionService: AgentSessionService,
    private readonly communication: AgentCommunicationService,
  ) {}

  /**
   * Delegate a task from one agent to another.
   * Creates a child session and notifies the target agent.
   */
  async delegate(request: DelegationRequest): Promise<{
    delegation_id: string;
    child_session_id: string;
  }> {
    const delegationId = uuid();

    // Create child session for the delegated task
    const childSession = await this.sessionService.create({
      agent_id: request.to_agent_id,
      plan: [
        {
          action: 'delegated_task',
          params: {
            task: request.task,
            context: request.context,
          },
        },
      ],
      state: {
        delegation_id: delegationId,
        delegated_from: request.from_session_id,
        delegated_by: request.from_agent_id,
        task: request.task,
        context: request.context,
        priority: request.priority ?? 0,
      },
    });

    // Store delegation record in Redis
    const record = {
      id: delegationId,
      from_session_id: request.from_session_id,
      from_agent_id: request.from_agent_id,
      to_agent_id: request.to_agent_id,
      child_session_id: childSession.id,
      task: request.task,
      status: 'pending',
      created_at: new Date().toISOString(),
      timeout_ms: request.timeout_ms ?? DEFAULT_TIMEOUT_MS,
    };

    await this.redis.set(
      `${DELEGATION_PREFIX}${delegationId}`,
      JSON.stringify(record),
      'EX',
      DELEGATION_TTL,
    );

    // Track delegation on parent session
    const parentSession = await this.sessionService.findOne(
      request.from_session_id,
    );
    const delegations = parentSession.state.delegations ?? [];
    delegations.push({
      id: delegationId,
      child_session_id: childSession.id,
      to_agent: request.to_agent_id,
      task: request.task,
      status: 'pending',
    });
    await this.sessionService.updateState(request.from_session_id, {
      delegations,
    });

    // Notify target agent via communication service
    await this.communication.sendMessage(
      request.from_agent_id,
      request.to_agent_id,
      'request',
      {
        delegation_id: delegationId,
        session_id: childSession.id,
        task: request.task,
        context: request.context,
        priority: request.priority ?? 0,
      },
      { channel: 'delegations' },
    );

    this.logger.log(
      `Delegation created: ${delegationId} from ${request.from_agent_id} → ${request.to_agent_id}`,
    );

    return {
      delegation_id: delegationId,
      child_session_id: childSession.id,
    };
  }

  /**
   * Report the result of a delegated task.
   */
  async reportResult(
    delegationId: string,
    result: any,
    success: boolean,
    error?: string,
  ): Promise<DelegationResult> {
    const raw = await this.redis.get(`${DELEGATION_PREFIX}${delegationId}`);
    if (!raw) throw new Error(`Delegation ${delegationId} not found`);

    const record = JSON.parse(raw);
    const startTime = new Date(record.created_at).getTime();
    const durationMs = Date.now() - startTime;

    const delegationResult: DelegationResult = {
      delegation_id: delegationId,
      child_session_id: record.child_session_id,
      status: success ? 'completed' : 'failed',
      result: success ? result : undefined,
      error: success ? undefined : error,
      duration_ms: durationMs,
    };

    // Update delegation record
    record.status = delegationResult.status;
    record.result = result;
    record.error = error;
    record.completed_at = new Date().toISOString();
    await this.redis.set(
      `${DELEGATION_PREFIX}${delegationId}`,
      JSON.stringify(record),
      'EX',
      DELEGATION_TTL,
    );

    // Update parent session's delegation tracking
    try {
      const parentSession = await this.sessionService.findOne(
        record.from_session_id,
      );
      const delegations = parentSession.state.delegations ?? [];
      const delegation = delegations.find((d: any) => d.id === delegationId);
      if (delegation) {
        delegation.status = delegationResult.status;
        delegation.result = result;
        delegation.error = error;
        await this.sessionService.updateState(record.from_session_id, {
          delegations,
        });
      }
    } catch {
      // Parent session may not exist anymore
    }

    // Notify the delegating agent
    await this.communication.sendMessage(
      record.to_agent_id,
      record.from_agent_id,
      'response',
      delegationResult,
      { channel: 'delegations', correlation_id: delegationId },
    );

    this.logger.log(
      `Delegation ${delegationId} completed: ${delegationResult.status} (${durationMs}ms)`,
    );

    return delegationResult;
  }

  /**
   * Get delegation record by ID.
   */
  async getDelegation(delegationId: string): Promise<any> {
    const raw = await this.redis.get(`${DELEGATION_PREFIX}${delegationId}`);
    if (!raw) throw new Error(`Delegation ${delegationId} not found`);
    return JSON.parse(raw);
  }

  /**
   * Get all delegations for a session.
   */
  async getDelegationsBySession(sessionId: string): Promise<any[]> {
    const session = await this.sessionService.findOne(sessionId);
    return session.state.delegations ?? [];
  }

  /**
   * Get pending delegations for an agent (via their inbox).
   */
  async getPendingDelegations(agentId: string): Promise<any[]> {
    const messages = await this.communication.getInbox(agentId);
    return messages
      .filter(
        (m) =>
          m.type === 'request' &&
          m.channel === 'delegations' &&
          m.payload?.delegation_id,
      )
      .map((m) => m.payload);
  }
}
