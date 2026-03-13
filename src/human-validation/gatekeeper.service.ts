import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  ApprovalRequest,
  ApprovalStatus,
  RiskLevel,
} from '../database/entities/approval-request.entity';
import { AgentSession } from '../database/entities/agent-session.entity';
import { AgentSessionService } from '../agent-session/agent-session.service';

/** Default expiration for approval requests (1 hour). */
const DEFAULT_EXPIRY_MS = 60 * 60 * 1000;

/** Actions that require approval by default based on risk level. */
const RISK_ASSESSMENT: Record<string, RiskLevel> = {
  delete: RiskLevel.HIGH,
  execute_code: RiskLevel.CRITICAL,
  send_email: RiskLevel.HIGH,
  modify_config: RiskLevel.HIGH,
  api_call_external: RiskLevel.MEDIUM,
  database_write: RiskLevel.MEDIUM,
  file_write: RiskLevel.LOW,
};

@Injectable()
export class GatekeeperService {
  private readonly logger = new Logger(GatekeeperService.name);

  constructor(
    @InjectRepository(ApprovalRequest)
    private readonly approvalRepo: Repository<ApprovalRequest>,
    private readonly sessionService: AgentSessionService,
  ) {}

  /**
   * Request approval for a high-risk action. Pauses the session until reviewed.
   */
  async requestApproval(
    sessionId: string,
    actionType: string,
    description: string,
    actionPayload: Record<string, any> = {},
    options?: { risk_level?: RiskLevel; step_index?: number; expires_in_ms?: number },
  ): Promise<ApprovalRequest> {
    // Verify session exists
    await this.sessionService.findOne(sessionId);

    const riskLevel =
      options?.risk_level ?? RISK_ASSESSMENT[actionType] ?? RiskLevel.MEDIUM;

    const expiresAt = new Date(
      Date.now() + (options?.expires_in_ms ?? DEFAULT_EXPIRY_MS),
    );

    const request = this.approvalRepo.create({
      session_id: sessionId,
      action_type: actionType,
      description,
      action_payload: actionPayload,
      risk_level: riskLevel,
      status: ApprovalStatus.PENDING,
      step_index: options?.step_index ?? null,
      expires_at: expiresAt,
    });

    const saved = await this.approvalRepo.save(request);

    // Pause the session while awaiting approval
    try {
      await this.sessionService.pause(sessionId);
    } catch {
      // Session may not be in RUNNING state; that's ok
    }

    this.logger.log(
      `Approval requested for session ${sessionId}: ${actionType} [${riskLevel}]`,
    );

    return saved;
  }

  /**
   * Approve a pending request.
   */
  async approve(
    requestId: string,
    reviewedBy: string,
    comment?: string,
  ): Promise<ApprovalRequest> {
    const request = await this.findPendingOrFail(requestId);

    request.status = ApprovalStatus.APPROVED;
    request.reviewed_by = reviewedBy;
    request.review_comment = comment ?? null;
    request.reviewed_at = new Date();

    const saved = await this.approvalRepo.save(request);

    this.logger.log(
      `Approval ${requestId} APPROVED by ${reviewedBy} for session ${request.session_id}`,
    );

    return saved;
  }

  /**
   * Reject a pending request.
   */
  async reject(
    requestId: string,
    reviewedBy: string,
    comment?: string,
  ): Promise<ApprovalRequest> {
    const request = await this.findPendingOrFail(requestId);

    request.status = ApprovalStatus.REJECTED;
    request.reviewed_by = reviewedBy;
    request.review_comment = comment ?? null;
    request.reviewed_at = new Date();

    const saved = await this.approvalRepo.save(request);

    this.logger.log(
      `Approval ${requestId} REJECTED by ${reviewedBy} for session ${request.session_id}`,
    );

    return saved;
  }

  /**
   * Get all pending approvals for a session.
   */
  async getPendingBySession(sessionId: string): Promise<ApprovalRequest[]> {
    return this.approvalRepo.find({
      where: { session_id: sessionId, status: ApprovalStatus.PENDING },
      order: { created_at: 'ASC' },
    });
  }

  /**
   * Get all approvals for a session regardless of status.
   */
  async getAllBySession(sessionId: string): Promise<ApprovalRequest[]> {
    return this.approvalRepo.find({
      where: { session_id: sessionId },
      order: { created_at: 'DESC' },
    });
  }

  /**
   * Get a single approval request by ID.
   */
  async findOne(id: string): Promise<ApprovalRequest> {
    const request = await this.approvalRepo.findOne({ where: { id } });
    if (!request) throw new NotFoundException(`Approval request ${id} not found`);
    return request;
  }

  /**
   * Check if an action requires approval based on its risk assessment.
   */
  assessRisk(actionType: string): RiskLevel {
    return RISK_ASSESSMENT[actionType] ?? RiskLevel.LOW;
  }

  /**
   * Check if a session has any blocking (pending) approval requests.
   */
  async isBlocked(sessionId: string): Promise<boolean> {
    const count = await this.approvalRepo.count({
      where: { session_id: sessionId, status: ApprovalStatus.PENDING },
    });
    return count > 0;
  }

  /**
   * Expire overdue pending requests.
   */
  async expireOverdue(): Promise<number> {
    const result = await this.approvalRepo
      .createQueryBuilder()
      .update(ApprovalRequest)
      .set({ status: ApprovalStatus.EXPIRED })
      .where('status = :status', { status: ApprovalStatus.PENDING })
      .andWhere('expires_at < :now', { now: new Date() })
      .execute();

    const affected = result.affected ?? 0;
    if (affected > 0) {
      this.logger.warn(`Expired ${affected} overdue approval requests`);
    }
    return affected;
  }

  // ─── Private ──────────────────────────────────────────────

  private async findPendingOrFail(id: string): Promise<ApprovalRequest> {
    const request = await this.findOne(id);
    if (request.status !== ApprovalStatus.PENDING) {
      throw new NotFoundException(
        `Approval request ${id} is not pending (current: ${request.status})`,
      );
    }
    if (request.expires_at && request.expires_at < new Date()) {
      request.status = ApprovalStatus.EXPIRED;
      await this.approvalRepo.save(request);
      throw new NotFoundException(`Approval request ${id} has expired`);
    }
    return request;
  }
}
