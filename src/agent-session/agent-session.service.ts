import { Injectable, Inject, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import Redis from 'ioredis';
import { REDIS_CLIENT } from '../redis/redis.module';
import { REDIS_KEYS, REDIS_TTL } from '../common/constants/redis-keys';
import {
  AgentSession,
  SessionStatus,
} from '../database/entities/agent-session.entity';
import { ToolCallLog } from '../database/entities/tool-call-log.entity';
import {
  SessionNotFoundException,
  SessionLockedException,
  OptimisticLockException,
  SessionStateException,
} from '../common/exceptions/session.exception';
import { CreateSessionDto, LogToolCallDto, CompleteToolCallDto } from './dto';

/** Valid state transitions */
const VALID_TRANSITIONS: Record<SessionStatus, SessionStatus[]> = {
  [SessionStatus.PENDING]: [SessionStatus.RUNNING, SessionStatus.FAILED],
  [SessionStatus.RUNNING]: [
    SessionStatus.PAUSED,
    SessionStatus.COMPLETED,
    SessionStatus.FAILED,
  ],
  [SessionStatus.PAUSED]: [SessionStatus.RUNNING, SessionStatus.FAILED],
  [SessionStatus.COMPLETED]: [],
  [SessionStatus.FAILED]: [SessionStatus.RECOVERING],
  [SessionStatus.RECOVERING]: [SessionStatus.RUNNING, SessionStatus.FAILED],
};

@Injectable()
export class AgentSessionService {
  private readonly logger = new Logger(AgentSessionService.name);

  constructor(
    @InjectRepository(AgentSession)
    private readonly sessionRepo: Repository<AgentSession>,
    @InjectRepository(ToolCallLog)
    private readonly toolCallRepo: Repository<ToolCallLog>,
    @Inject(REDIS_CLIENT)
    private readonly redis: Redis,
  ) {}

  // ─── Session CRUD ──────────────────────────────────────────

  async create(dto: CreateSessionDto): Promise<AgentSession> {
    const session = this.sessionRepo.create({
      agent_id: dto.agent_id,
      plan: dto.plan ?? [],
      state: dto.state ?? {},
    });
    return this.sessionRepo.save(session);
  }

  async findOne(id: string): Promise<AgentSession> {
    const session = await this.sessionRepo.findOne({
      where: { id },
      relations: ['tool_calls'],
    });
    if (!session) throw new SessionNotFoundException(id);
    return session;
  }

  async findByAgent(agentId: string): Promise<AgentSession[]> {
    return this.sessionRepo.find({
      where: { agent_id: agentId },
      order: { created_at: 'DESC' },
    });
  }

  // ─── State Machine ────────────────────────────────────────

  async transition(
    id: string,
    targetStatus: SessionStatus,
    workerId?: string,
  ): Promise<AgentSession> {
    const session = await this.findOne(id);

    const allowed = VALID_TRANSITIONS[session.status];
    if (!allowed.includes(targetStatus)) {
      throw new SessionStateException(
        `Cannot transition from ${session.status} to ${targetStatus}`,
      );
    }

    session.status = targetStatus;

    if (targetStatus === SessionStatus.RUNNING) {
      session.started_at = session.started_at ?? new Date();
      if (workerId) session.worker_id = workerId;
    }

    if (
      targetStatus === SessionStatus.COMPLETED ||
      targetStatus === SessionStatus.FAILED
    ) {
      session.completed_at = new Date();
    }

    try {
      return await this.sessionRepo.save(session);
    } catch (error: any) {
      if (error.name === 'OptimisticLockVersionMismatchError') {
        throw new OptimisticLockException(id);
      }
      throw error;
    }
  }

  async start(id: string, workerId: string): Promise<AgentSession> {
    return this.transition(id, SessionStatus.RUNNING, workerId);
  }

  async pause(id: string): Promise<AgentSession> {
    return this.transition(id, SessionStatus.PAUSED);
  }

  async complete(id: string): Promise<AgentSession> {
    return this.transition(id, SessionStatus.COMPLETED);
  }

  async fail(id: string, error: string): Promise<AgentSession> {
    const session = await this.findOne(id);
    session.error = error;
    await this.sessionRepo.save(session);
    return this.transition(id, SessionStatus.FAILED);
  }

  async recover(id: string): Promise<AgentSession> {
    return this.transition(id, SessionStatus.RECOVERING);
  }

  // ─── Step Tracking ────────────────────────────────────────

  async advanceStep(id: string): Promise<AgentSession> {
    const session = await this.findOne(id);
    if (session.status !== SessionStatus.RUNNING) {
      throw new SessionStateException('Can only advance step on a RUNNING session');
    }
    session.current_step += 1;

    try {
      return await this.sessionRepo.save(session);
    } catch (error: any) {
      if (error.name === 'OptimisticLockVersionMismatchError') {
        throw new OptimisticLockException(id);
      }
      throw error;
    }
  }

  async updateState(
    id: string,
    patch: Record<string, any>,
  ): Promise<AgentSession> {
    const session = await this.findOne(id);
    session.state = { ...session.state, ...patch };

    try {
      return await this.sessionRepo.save(session);
    } catch (error: any) {
      if (error.name === 'OptimisticLockVersionMismatchError') {
        throw new OptimisticLockException(id);
      }
      throw error;
    }
  }

  // ─── Distributed Locking ──────────────────────────────────

  async acquireLock(sessionId: string, workerId: string): Promise<boolean> {
    const key = REDIS_KEYS.SESSION_LOCK(sessionId);
    const result = await this.redis.set(
      key,
      workerId,
      'EX',
      REDIS_TTL.SESSION_LOCK,
      'NX',
    );
    return result === 'OK';
  }

  async releaseLock(sessionId: string, workerId: string): Promise<boolean> {
    const key = REDIS_KEYS.SESSION_LOCK(sessionId);
    const current = await this.redis.get(key);
    if (current !== workerId) return false;
    await this.redis.del(key);
    return true;
  }

  async isLocked(sessionId: string): Promise<boolean> {
    const key = REDIS_KEYS.SESSION_LOCK(sessionId);
    return (await this.redis.exists(key)) === 1;
  }

  // ─── Worker Heartbeat ─────────────────────────────────────

  async sendHeartbeat(workerId: string): Promise<void> {
    const key = REDIS_KEYS.WORKER_HEARTBEAT(workerId);
    await this.redis.set(key, Date.now().toString(), 'EX', REDIS_TTL.HEARTBEAT);
  }

  async isWorkerAlive(workerId: string): Promise<boolean> {
    const key = REDIS_KEYS.WORKER_HEARTBEAT(workerId);
    return (await this.redis.exists(key)) === 1;
  }

  // ─── Tool Call Logging ────────────────────────────────────

  async logToolCall(sessionId: string, dto: LogToolCallDto): Promise<ToolCallLog> {
    // Check idempotency — return existing if already logged
    const existing = await this.toolCallRepo.findOne({
      where: { idempotency_key: dto.idempotency_key },
    });
    if (existing) return existing;

    // Verify session exists
    await this.findOne(sessionId);

    const toolCall = this.toolCallRepo.create({
      session_id: sessionId,
      idempotency_key: dto.idempotency_key,
      tool_name: dto.tool_name,
      input: dto.input,
      step_index: dto.step_index,
      status: 'pending',
    });
    return this.toolCallRepo.save(toolCall);
  }

  async completeToolCall(
    toolCallId: string,
    dto: CompleteToolCallDto,
  ): Promise<ToolCallLog> {
    const toolCall = await this.toolCallRepo.findOne({
      where: { id: toolCallId },
    });
    if (!toolCall) {
      throw new SessionNotFoundException(`Tool call ${toolCallId} not found`);
    }

    toolCall.output = dto.output;
    toolCall.status = dto.status;
    toolCall.completed_at_time = new Date();
    return this.toolCallRepo.save(toolCall);
  }

  async getToolCalls(sessionId: string): Promise<ToolCallLog[]> {
    return this.toolCallRepo.find({
      where: { session_id: sessionId },
      order: { step_index: 'ASC' },
    });
  }
}
