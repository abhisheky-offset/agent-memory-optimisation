import {
  Controller,
  Get,
  Post,
  Put,
  Param,
  Body,
  Query,
} from '@nestjs/common';
import { ResponseUtil } from '../common/interfaces';
import { GatekeeperService } from './gatekeeper.service';
import { AuditorService } from './auditor.service';
import { StrategistService } from './strategist.service';
import { RequestApprovalDto, ReviewApprovalDto } from './dto/request-approval.dto';
import { CreateReviewDto, UpdateReviewDto } from './dto/create-review.dto';
import { IssueDirectiveDto, SupersedeDirectiveDto } from './dto/issue-directive.dto';
import { AuditVerdict } from '../database/entities/audit-review.entity';

@Controller('sessions/:sessionId/validation')
export class HumanValidationController {
  constructor(
    private readonly gatekeeper: GatekeeperService,
    private readonly auditor: AuditorService,
    private readonly strategist: StrategistService,
  ) {}

  // ─── Gatekeeper (Approval Gate) ───────────────────────────

  @Post('approvals')
  async requestApproval(
    @Param('sessionId') sessionId: string,
    @Body() dto: RequestApprovalDto,
  ) {
    const request = await this.gatekeeper.requestApproval(
      sessionId,
      dto.action_type,
      dto.description,
      dto.action_payload,
      {
        risk_level: dto.risk_level,
        step_index: dto.step_index,
        expires_in_ms: dto.expires_in_ms,
      },
    );
    return ResponseUtil.success(request, 'Approval request created — session paused');
  }

  @Get('approvals')
  async getApprovals(
    @Param('sessionId') sessionId: string,
    @Query('status') status?: string,
  ) {
    const approvals =
      status === 'pending'
        ? await this.gatekeeper.getPendingBySession(sessionId)
        : await this.gatekeeper.getAllBySession(sessionId);
    return ResponseUtil.success(approvals, 'Approval requests retrieved');
  }

  @Get('approvals/:approvalId')
  async getApproval(@Param('approvalId') approvalId: string) {
    const request = await this.gatekeeper.findOne(approvalId);
    return ResponseUtil.success(request, 'Approval request retrieved');
  }

  @Post('approvals/:approvalId/approve')
  async approve(
    @Param('approvalId') approvalId: string,
    @Body() dto: ReviewApprovalDto,
  ) {
    const request = await this.gatekeeper.approve(
      approvalId,
      dto.reviewed_by,
      dto.comment,
    );
    return ResponseUtil.success(request, 'Action approved');
  }

  @Post('approvals/:approvalId/reject')
  async reject(
    @Param('approvalId') approvalId: string,
    @Body() dto: ReviewApprovalDto,
  ) {
    const request = await this.gatekeeper.reject(
      approvalId,
      dto.reviewed_by,
      dto.comment,
    );
    return ResponseUtil.success(request, 'Action rejected');
  }

  @Get('approvals/blocked')
  async isBlocked(@Param('sessionId') sessionId: string) {
    const blocked = await this.gatekeeper.isBlocked(sessionId);
    return ResponseUtil.success({ blocked }, blocked ? 'Session is blocked by pending approvals' : 'Session is not blocked');
  }

  // ─── Auditor (Post-Action Review) ─────────────────────────

  @Post('reviews')
  async createReview(
    @Param('sessionId') sessionId: string,
    @Body() dto: CreateReviewDto,
  ) {
    const review = await this.auditor.createReview(
      sessionId,
      dto.reviewer,
      dto.verdict,
      dto.action_summary,
      {
        tool_call_id: dto.tool_call_id,
        step_index: dto.step_index,
        action_output: dto.action_output,
        feedback: dto.feedback,
        tags: dto.tags,
      },
    );
    return ResponseUtil.success(review, 'Audit review created');
  }

  @Get('reviews')
  async getReviews(
    @Param('sessionId') sessionId: string,
    @Query('verdict') verdict?: string,
  ) {
    const reviews = verdict
      ? await this.auditor.getByVerdict(verdict as AuditVerdict)
      : await this.auditor.getBySession(sessionId);
    return ResponseUtil.success(reviews, 'Audit reviews retrieved');
  }

  @Get('reviews/stats')
  async getReviewStats(@Param('sessionId') sessionId: string) {
    const stats = await this.auditor.getSessionStats(sessionId);
    return ResponseUtil.success(stats, 'Audit statistics retrieved');
  }

  @Put('reviews/:reviewId')
  async updateReview(
    @Param('reviewId') reviewId: string,
    @Body() dto: UpdateReviewDto,
  ) {
    const review = await this.auditor.updateReview(reviewId, dto);
    return ResponseUtil.success(review, 'Audit review updated');
  }

  // ─── Strategist (Strategic Oversight) ─────────────────────

  @Post('directives')
  async issueDirective(
    @Param('sessionId') sessionId: string,
    @Body() dto: IssueDirectiveDto,
  ) {
    const directive = await this.strategist.issueDirective(
      sessionId,
      dto.issued_by,
      dto.type,
      dto.content,
      {
        priority: dto.priority,
        rationale: dto.rationale,
        metadata: dto.metadata,
      },
    );
    return ResponseUtil.success(directive, 'Strategic directive issued');
  }

  @Get('directives')
  async getDirectives(
    @Param('sessionId') sessionId: string,
    @Query('active_only') activeOnly?: string,
  ) {
    const directives =
      activeOnly === 'true'
        ? await this.strategist.getActiveDirectives(sessionId)
        : await this.strategist.getAllBySession(sessionId);
    return ResponseUtil.success(directives, 'Strategic directives retrieved');
  }

  @Get('directives/overview')
  async getOverview(@Param('sessionId') sessionId: string) {
    const overview = await this.strategist.getOverview(sessionId);
    return ResponseUtil.success(overview, 'Strategic overview retrieved');
  }

  @Get('directives/:directiveId')
  async getDirective(@Param('directiveId') directiveId: string) {
    const directive = await this.strategist.findOne(directiveId);
    return ResponseUtil.success(directive, 'Strategic directive retrieved');
  }

  @Post('directives/:directiveId/supersede')
  async supersede(
    @Param('directiveId') directiveId: string,
    @Body() dto: SupersedeDirectiveDto,
  ) {
    const directive = await this.strategist.supersede(
      directiveId,
      dto.issued_by,
      dto.new_content,
      {
        priority: dto.priority,
        rationale: dto.rationale,
        metadata: dto.metadata,
      },
    );
    return ResponseUtil.success(directive, 'Directive superseded with new directive');
  }

  @Post('directives/:directiveId/cancel')
  async cancelDirective(@Param('directiveId') directiveId: string) {
    const directive = await this.strategist.cancel(directiveId);
    return ResponseUtil.success(directive, 'Directive cancelled');
  }
}
