import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
} from '@nestjs/common';
import { ResponseUtil } from '../common/interfaces';
import { CostTrackingService } from './cost-tracking.service';
import { LlmJudgeService } from './llm-judge.service';
import { RetrievalMetricsService } from './retrieval-metrics.service';
import { EvaluateResponseDto, BatchEvaluateDto } from './dto/evaluate-response.dto';
import { EvaluateRetrievalDto } from './dto/evaluate-retrieval.dto';

@Controller('evaluation')
export class EvaluationController {
  constructor(
    private readonly costTracking: CostTrackingService,
    private readonly llmJudge: LlmJudgeService,
    private readonly retrievalMetrics: RetrievalMetricsService,
  ) {}

  // ─── Cost Tracking ────────────────────────────────────────

  @Get('costs/global')
  async getGlobalCosts() {
    const costs = await this.costTracking.getGlobalCosts();
    return ResponseUtil.success(costs, 'Global cost summary retrieved');
  }

  @Get('costs/conversations/:conversationId')
  async getConversationCosts(@Param('conversationId') conversationId: string) {
    const costs = await this.costTracking.getConversationCosts(conversationId);
    return ResponseUtil.success(costs, 'Conversation cost summary retrieved');
  }

  @Get('costs/conversations/:conversationId/range')
  async getConversationCostsByRange(
    @Param('conversationId') conversationId: string,
    @Query('from') from: string,
    @Query('to') to: string,
  ) {
    const costs = await this.costTracking.getConversationCostsByRange(
      conversationId,
      new Date(from),
      new Date(to),
    );
    return ResponseUtil.success(costs, 'Conversation cost summary for range retrieved');
  }

  @Post('costs/estimate')
  async estimateCost(
    @Body() body: { model: string; input_tokens: number; output_tokens: number },
  ) {
    const cost = this.costTracking.estimateCost(
      body.model,
      body.input_tokens,
      body.output_tokens,
    );
    return ResponseUtil.success(
      { model: body.model, input_tokens: body.input_tokens, output_tokens: body.output_tokens, estimated_cost: cost },
      'Cost estimate calculated',
    );
  }

  // ─── LLM Judge ────────────────────────────────────────────

  @Post('judge')
  async evaluateResponse(@Body() dto: EvaluateResponseDto) {
    const evaluation = await this.llmJudge.evaluate(
      dto.user_query,
      dto.assistant_response,
      dto.context,
    );
    return ResponseUtil.success(evaluation, 'Response evaluation completed');
  }

  @Post('judge/batch')
  async evaluateResponseBatch(@Body() dto: BatchEvaluateDto) {
    const evaluations = await this.llmJudge.evaluateBatch(dto.items);
    return ResponseUtil.success(evaluations, 'Batch evaluation completed');
  }

  // ─── Retrieval Metrics ────────────────────────────────────

  @Post('retrieval')
  async evaluateRetrieval(@Body() dto: EvaluateRetrievalDto) {
    const metrics = await this.retrievalMetrics.evaluate(
      dto.query,
      dto.retrieved_chunks,
      dto.relevance_threshold,
      dto.total_relevant_estimate,
    );
    return ResponseUtil.success(metrics, 'Retrieval metrics calculated');
  }
}
