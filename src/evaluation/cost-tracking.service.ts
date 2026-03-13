import { Injectable, Inject, Logger } from '@nestjs/common';
import Redis from 'ioredis';
import { REDIS_CLIENT } from '../redis/redis.module';
import { TokenCounterService } from '../token-counter/token-counter.service';
import {
  TokenUsageRecord,
  CostSummary,
} from './interfaces/evaluation.interface';

/** Cost per 1M tokens for different models (in USD). Configurable. */
const MODEL_COSTS: Record<string, { input: number; output: number }> = {
  'llama3.1:latest': { input: 0, output: 0 },       // Local model, no API cost
  'nomic-embed-text': { input: 0, output: 0 },       // Local embedding model
  'llava': { input: 0, output: 0 },                  // Local vision model
  'gpt-4o': { input: 2.50, output: 10.00 },
  'gpt-4o-mini': { input: 0.15, output: 0.60 },
  'text-embedding-3-small': { input: 0.02, output: 0 },
};

const REDIS_COST_PREFIX = 'cost:';
const COST_TTL = 60 * 60 * 24 * 30; // 30 days

@Injectable()
export class CostTrackingService {
  private readonly logger = new Logger(CostTrackingService.name);

  constructor(
    @Inject(REDIS_CLIENT)
    private readonly redis: Redis,
    private readonly tokenCounter: TokenCounterService,
  ) {}

  /**
   * Record token usage for a pipeline stage.
   */
  async recordUsage(
    conversationId: string,
    model: string,
    stage: string,
    inputText: string,
    outputText: string,
  ): Promise<TokenUsageRecord> {
    const inputTokens = this.tokenCounter.countTokens(inputText);
    const outputTokens = this.tokenCounter.countTokens(outputText);
    const totalTokens = inputTokens + outputTokens;
    const estimatedCost = this.estimateCost(model, inputTokens, outputTokens);

    const record: TokenUsageRecord = {
      conversation_id: conversationId,
      model,
      stage,
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      total_tokens: totalTokens,
      estimated_cost: estimatedCost,
      timestamp: new Date(),
    };

    // Store in Redis sorted set (by timestamp) for the conversation
    const key = `${REDIS_COST_PREFIX}${conversationId}`;
    await this.redis.zadd(
      key,
      record.timestamp.getTime(),
      JSON.stringify(record),
    );
    await this.redis.expire(key, COST_TTL);

    // Also track global aggregates
    await this.incrementGlobalCounters(model, stage, totalTokens, estimatedCost);

    return record;
  }

  /**
   * Record pre-counted token usage (when you already know the counts).
   */
  async recordPreCounted(
    conversationId: string,
    model: string,
    stage: string,
    inputTokens: number,
    outputTokens: number,
  ): Promise<TokenUsageRecord> {
    const totalTokens = inputTokens + outputTokens;
    const estimatedCost = this.estimateCost(model, inputTokens, outputTokens);

    const record: TokenUsageRecord = {
      conversation_id: conversationId,
      model,
      stage,
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      total_tokens: totalTokens,
      estimated_cost: estimatedCost,
      timestamp: new Date(),
    };

    const key = `${REDIS_COST_PREFIX}${conversationId}`;
    await this.redis.zadd(
      key,
      record.timestamp.getTime(),
      JSON.stringify(record),
    );
    await this.redis.expire(key, COST_TTL);

    await this.incrementGlobalCounters(model, stage, totalTokens, estimatedCost);

    return record;
  }

  /**
   * Get cost summary for a conversation.
   */
  async getConversationCosts(conversationId: string): Promise<CostSummary> {
    const key = `${REDIS_COST_PREFIX}${conversationId}`;
    const rawRecords = await this.redis.zrange(key, 0, -1);

    return this.aggregateRecords(rawRecords);
  }

  /**
   * Get cost summary for a conversation within a time range.
   */
  async getConversationCostsByRange(
    conversationId: string,
    from: Date,
    to: Date,
  ): Promise<CostSummary> {
    const key = `${REDIS_COST_PREFIX}${conversationId}`;
    const rawRecords = await this.redis.zrangebyscore(
      key,
      from.getTime(),
      to.getTime(),
    );

    return this.aggregateRecords(rawRecords);
  }

  /**
   * Get global cost totals from counters.
   */
  async getGlobalCosts(): Promise<{
    total_tokens: number;
    total_estimated_cost: number;
    by_model: Record<string, { tokens: number; cost: number }>;
    by_stage: Record<string, { tokens: number; cost: number }>;
  }> {
    const totalTokens = parseInt(
      (await this.redis.get(`${REDIS_COST_PREFIX}global:tokens`)) || '0',
      10,
    );
    const totalCost = parseFloat(
      (await this.redis.get(`${REDIS_COST_PREFIX}global:cost`)) || '0',
    );

    // Scan for model and stage keys
    const byModel: Record<string, { tokens: number; cost: number }> = {};
    const byStage: Record<string, { tokens: number; cost: number }> = {};

    const modelKeys = await this.redis.keys(`${REDIS_COST_PREFIX}model:*:tokens`);
    for (const key of modelKeys) {
      const model = key.replace(`${REDIS_COST_PREFIX}model:`, '').replace(':tokens', '');
      const tokens = parseInt((await this.redis.get(key)) || '0', 10);
      const cost = parseFloat(
        (await this.redis.get(`${REDIS_COST_PREFIX}model:${model}:cost`)) || '0',
      );
      byModel[model] = { tokens, cost };
    }

    const stageKeys = await this.redis.keys(`${REDIS_COST_PREFIX}stage:*:tokens`);
    for (const key of stageKeys) {
      const stage = key.replace(`${REDIS_COST_PREFIX}stage:`, '').replace(':tokens', '');
      const tokens = parseInt((await this.redis.get(key)) || '0', 10);
      const cost = parseFloat(
        (await this.redis.get(`${REDIS_COST_PREFIX}stage:${stage}:cost`)) || '0',
      );
      byStage[stage] = { tokens, cost };
    }

    return { total_tokens: totalTokens, total_estimated_cost: totalCost, by_model: byModel, by_stage: byStage };
  }

  /**
   * Estimate cost based on model pricing.
   */
  estimateCost(model: string, inputTokens: number, outputTokens: number): number {
    const pricing = MODEL_COSTS[model] || { input: 0, output: 0 };
    return (
      (inputTokens / 1_000_000) * pricing.input +
      (outputTokens / 1_000_000) * pricing.output
    );
  }

  // ─── Private ─────────────────────────────────────────────

  private aggregateRecords(rawRecords: string[]): CostSummary {
    const summary: CostSummary = {
      total_tokens: 0,
      total_input_tokens: 0,
      total_output_tokens: 0,
      total_estimated_cost: 0,
      by_model: {},
      by_stage: {},
      record_count: rawRecords.length,
    };

    for (const raw of rawRecords) {
      try {
        const record: TokenUsageRecord = JSON.parse(raw);
        summary.total_tokens += record.total_tokens;
        summary.total_input_tokens += record.input_tokens;
        summary.total_output_tokens += record.output_tokens;
        summary.total_estimated_cost += record.estimated_cost;

        // By model
        if (!summary.by_model[record.model]) {
          summary.by_model[record.model] = { tokens: 0, cost: 0 };
        }
        summary.by_model[record.model].tokens += record.total_tokens;
        summary.by_model[record.model].cost += record.estimated_cost;

        // By stage
        if (!summary.by_stage[record.stage]) {
          summary.by_stage[record.stage] = { tokens: 0, cost: 0 };
        }
        summary.by_stage[record.stage].tokens += record.total_tokens;
        summary.by_stage[record.stage].cost += record.estimated_cost;
      } catch {
        // Skip malformed records
      }
    }

    return summary;
  }

  private async incrementGlobalCounters(
    model: string,
    stage: string,
    tokens: number,
    cost: number,
  ): Promise<void> {
    const costStr = Math.round(cost * 1_000_000).toString(); // Store as micro-dollars for integer ops

    await Promise.all([
      this.redis.incrby(`${REDIS_COST_PREFIX}global:tokens`, tokens),
      this.redis.incrbyfloat(`${REDIS_COST_PREFIX}global:cost`, cost),
      this.redis.incrby(`${REDIS_COST_PREFIX}model:${model}:tokens`, tokens),
      this.redis.incrbyfloat(`${REDIS_COST_PREFIX}model:${model}:cost`, cost),
      this.redis.incrby(`${REDIS_COST_PREFIX}stage:${stage}:tokens`, tokens),
      this.redis.incrbyfloat(`${REDIS_COST_PREFIX}stage:${stage}:cost`, cost),
    ]);
  }
}
