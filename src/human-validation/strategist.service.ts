import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  StrategicDirective,
  DirectiveType,
  DirectiveStatus,
} from '../database/entities/strategic-directive.entity';
import { AgentSessionService } from '../agent-session/agent-session.service';

@Injectable()
export class StrategistService {
  private readonly logger = new Logger(StrategistService.name);

  constructor(
    @InjectRepository(StrategicDirective)
    private readonly directiveRepo: Repository<StrategicDirective>,
    private readonly sessionService: AgentSessionService,
  ) {}

  /**
   * Issue a new strategic directive for a session.
   */
  async issueDirective(
    sessionId: string,
    issuedBy: string,
    type: DirectiveType,
    content: string,
    options?: {
      priority?: number;
      rationale?: string;
      metadata?: Record<string, any>;
    },
  ): Promise<StrategicDirective> {
    // Verify session exists
    await this.sessionService.findOne(sessionId);

    const directive = this.directiveRepo.create({
      session_id: sessionId,
      issued_by: issuedBy,
      type,
      content,
      priority: options?.priority ?? 0,
      rationale: options?.rationale ?? null,
      metadata: options?.metadata ?? {},
      status: DirectiveStatus.ACTIVE,
    });

    const saved = await this.directiveRepo.save(directive);

    // Inject directive into session state for the agent to read
    const session = await this.sessionService.findOne(sessionId);
    const existingDirectives = session.state.directives ?? [];
    existingDirectives.push({
      id: saved.id,
      type: saved.type,
      content: saved.content,
      priority: saved.priority,
    });
    await this.sessionService.updateState(sessionId, {
      directives: existingDirectives,
    });

    this.logger.log(
      `Directive issued: session=${sessionId} type=${type} by ${issuedBy}`,
    );

    return saved;
  }

  /**
   * Get all active directives for a session, ordered by priority (highest first).
   */
  async getActiveDirectives(sessionId: string): Promise<StrategicDirective[]> {
    return this.directiveRepo.find({
      where: { session_id: sessionId, status: DirectiveStatus.ACTIVE },
      order: { priority: 'DESC', created_at: 'ASC' },
    });
  }

  /**
   * Get all directives for a session.
   */
  async getAllBySession(sessionId: string): Promise<StrategicDirective[]> {
    return this.directiveRepo.find({
      where: { session_id: sessionId },
      order: { created_at: 'DESC' },
    });
  }

  /**
   * Get a single directive by ID.
   */
  async findOne(id: string): Promise<StrategicDirective> {
    const directive = await this.directiveRepo.findOne({ where: { id } });
    if (!directive)
      throw new NotFoundException(`Strategic directive ${id} not found`);
    return directive;
  }

  /**
   * Update a directive's status.
   */
  async updateStatus(
    id: string,
    status: DirectiveStatus,
  ): Promise<StrategicDirective> {
    const directive = await this.findOne(id);
    directive.status = status;
    return this.directiveRepo.save(directive);
  }

  /**
   * Supersede a directive with a new one.
   */
  async supersede(
    oldDirectiveId: string,
    issuedBy: string,
    newContent: string,
    options?: {
      priority?: number;
      rationale?: string;
      metadata?: Record<string, any>;
    },
  ): Promise<StrategicDirective> {
    const old = await this.findOne(oldDirectiveId);
    old.status = DirectiveStatus.SUPERSEDED;
    await this.directiveRepo.save(old);

    return this.issueDirective(old.session_id, issuedBy, old.type, newContent, {
      priority: options?.priority ?? old.priority,
      rationale: options?.rationale ?? `Supersedes directive ${oldDirectiveId}`,
      metadata: options?.metadata ?? old.metadata,
    });
  }

  /**
   * Cancel a directive.
   */
  async cancel(id: string): Promise<StrategicDirective> {
    return this.updateStatus(id, DirectiveStatus.CANCELLED);
  }

  /**
   * Get a strategic overview for a session: active directives grouped by type.
   */
  async getOverview(
    sessionId: string,
  ): Promise<Record<DirectiveType, StrategicDirective[]>> {
    const directives = await this.getActiveDirectives(sessionId);

    const overview: Record<string, StrategicDirective[]> = {
      [DirectiveType.GOAL]: [],
      [DirectiveType.PRIORITY]: [],
      [DirectiveType.CONSTRAINT]: [],
      [DirectiveType.OVERRIDE]: [],
    };

    for (const d of directives) {
      overview[d.type].push(d);
    }

    return overview as Record<DirectiveType, StrategicDirective[]>;
  }
}
