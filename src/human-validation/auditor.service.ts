import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  AuditReview,
  AuditVerdict,
} from '../database/entities/audit-review.entity';

@Injectable()
export class AuditorService {
  private readonly logger = new Logger(AuditorService.name);

  constructor(
    @InjectRepository(AuditReview)
    private readonly reviewRepo: Repository<AuditReview>,
  ) {}

  /**
   * Create an audit review for a completed action.
   */
  async createReview(
    sessionId: string,
    reviewer: string,
    verdict: AuditVerdict,
    actionSummary: string,
    options?: {
      tool_call_id?: string;
      step_index?: number;
      action_output?: Record<string, any>;
      feedback?: string;
      tags?: string[];
    },
  ): Promise<AuditReview> {
    const review = this.reviewRepo.create({
      session_id: sessionId,
      reviewer,
      verdict,
      action_summary: actionSummary,
      tool_call_id: options?.tool_call_id ?? null,
      step_index: options?.step_index ?? null,
      action_output: options?.action_output ?? {},
      feedback: options?.feedback ?? null,
      tags: options?.tags ?? [],
    });

    const saved = await this.reviewRepo.save(review);

    this.logger.log(
      `Audit review created: session=${sessionId} verdict=${verdict} by ${reviewer}`,
    );

    return saved;
  }

  /**
   * Get all reviews for a session.
   */
  async getBySession(sessionId: string): Promise<AuditReview[]> {
    return this.reviewRepo.find({
      where: { session_id: sessionId },
      order: { created_at: 'DESC' },
    });
  }

  /**
   * Get reviews by verdict across all sessions.
   */
  async getByVerdict(verdict: AuditVerdict): Promise<AuditReview[]> {
    return this.reviewRepo.find({
      where: { verdict },
      order: { created_at: 'DESC' },
    });
  }

  /**
   * Get a single review by ID.
   */
  async findOne(id: string): Promise<AuditReview> {
    const review = await this.reviewRepo.findOne({ where: { id } });
    if (!review) throw new NotFoundException(`Audit review ${id} not found`);
    return review;
  }

  /**
   * Update verdict and feedback on an existing review.
   */
  async updateReview(
    id: string,
    updates: { verdict?: AuditVerdict; feedback?: string; tags?: string[] },
  ): Promise<AuditReview> {
    const review = await this.findOne(id);

    if (updates.verdict !== undefined) review.verdict = updates.verdict;
    if (updates.feedback !== undefined) review.feedback = updates.feedback;
    if (updates.tags !== undefined) review.tags = updates.tags;

    return this.reviewRepo.save(review);
  }

  /**
   * Get audit statistics for a session.
   */
  async getSessionStats(
    sessionId: string,
  ): Promise<Record<AuditVerdict, number>> {
    const reviews = await this.getBySession(sessionId);

    const stats: Record<string, number> = {
      [AuditVerdict.VERIFIED]: 0,
      [AuditVerdict.REJECTED]: 0,
      [AuditVerdict.NEEDS_REVISION]: 0,
      [AuditVerdict.FLAGGED]: 0,
    };

    for (const r of reviews) {
      stats[r.verdict] = (stats[r.verdict] || 0) + 1;
    }

    return stats as Record<AuditVerdict, number>;
  }

  /**
   * Get flagged reviews that need attention.
   */
  async getFlaggedReviews(): Promise<AuditReview[]> {
    return this.reviewRepo.find({
      where: { verdict: AuditVerdict.FLAGGED },
      order: { created_at: 'DESC' },
    });
  }
}
