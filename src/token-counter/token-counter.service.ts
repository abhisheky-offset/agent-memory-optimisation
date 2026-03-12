import { Injectable, Inject, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { encoding_for_model, TiktokenModel } from 'tiktoken';
import Redis from 'ioredis';
import { REDIS_CLIENT } from '../redis/redis.module';
import { REDIS_KEYS, REDIS_TTL } from '../common/constants/redis-keys';
import { TOKEN_DEFAULTS } from '../common/constants/tokens';
import { ITokenBudget, ITokenAllocation } from '../common/interfaces/token-budget.interface';

@Injectable()
export class TokenCounterService implements OnModuleDestroy {
  private readonly encoder;
  private readonly tokenThreshold: number;
  private readonly safetyBuffer: number;

  constructor(
    @Inject(REDIS_CLIENT)
    private readonly redis: Redis,
    private readonly configService: ConfigService,
  ) {
    this.encoder = encoding_for_model('gpt-4o' as TiktokenModel);
    this.tokenThreshold = this.configService.get<number>(
      'memory.tokenThreshold',
      TOKEN_DEFAULTS.THRESHOLD,
    );
    this.safetyBuffer = this.configService.get<number>(
      'memory.tokenSafetyBuffer',
      TOKEN_DEFAULTS.SAFETY_BUFFER,
    );
  }

  onModuleDestroy() {
    this.encoder.free();
  }

  /**
   * Count tokens in a text string using tiktoken.
   */
  countTokens(text: string): number {
    return this.encoder.encode(text).length;
  }

  /**
   * Count tokens for multiple texts in batch.
   */
  countTokensBatch(texts: string[]): number[] {
    return texts.map((text) => this.encoder.encode(text).length);
  }

  /**
   * Get the configured token threshold (max tokens before summarization triggers).
   */
  getThreshold(): number {
    return this.tokenThreshold;
  }

  /**
   * Get the effective budget (threshold minus safety buffer).
   */
  getEffectiveBudget(): number {
    return this.tokenThreshold - this.safetyBuffer;
  }

  /**
   * Allocate token budget across memory tiers.
   */
  allocateBudget(budget?: Partial<ITokenBudget>): ITokenAllocation {
    const total = budget?.total ?? this.getEffectiveBudget();
    const stmRatio = budget?.stm_ratio ?? TOKEN_DEFAULTS.STM_RATIO;
    const summaryRatio = budget?.summary_ratio ?? TOKEN_DEFAULTS.SUMMARY_RATIO;
    const vectorRatio = budget?.vector_ratio ?? TOKEN_DEFAULTS.VECTOR_RATIO;
    const systemRatio = budget?.system_ratio ?? TOKEN_DEFAULTS.SYSTEM_RATIO;

    return {
      stm: Math.floor(total * stmRatio),
      summary: Math.floor(total * summaryRatio),
      vector: Math.floor(total * vectorRatio),
      system: Math.floor(total * systemRatio),
      total,
    };
  }

  /**
   * Get the cached total token count for a conversation.
   * Returns null if no cached value exists.
   */
  async getConversationTokenCount(conversationId: string): Promise<number | null> {
    const key = REDIS_KEYS.TOKEN_COUNT(conversationId);
    const cached = await this.redis.get(key);
    return cached ? parseInt(cached, 10) : null;
  }

  /**
   * Set (or update) the cached total token count for a conversation.
   */
  async setConversationTokenCount(conversationId: string, count: number): Promise<void> {
    const key = REDIS_KEYS.TOKEN_COUNT(conversationId);
    await this.redis.set(key, count.toString(), 'EX', REDIS_TTL.TOKEN_COUNT);
  }

  /**
   * Increment the cached token count for a conversation by a delta.
   * If no cache exists, sets it to the delta value.
   */
  async incrementConversationTokenCount(
    conversationId: string,
    delta: number,
  ): Promise<number> {
    const key = REDIS_KEYS.TOKEN_COUNT(conversationId);
    const exists = await this.redis.exists(key);

    if (exists) {
      const newCount = await this.redis.incrby(key, delta);
      await this.redis.expire(key, REDIS_TTL.TOKEN_COUNT);
      return newCount;
    }

    await this.redis.set(key, delta.toString(), 'EX', REDIS_TTL.TOKEN_COUNT);
    return delta;
  }

  /**
   * Check whether a conversation has exceeded the token threshold.
   */
  async isOverThreshold(conversationId: string): Promise<boolean> {
    const count = await this.getConversationTokenCount(conversationId);
    if (count === null) return false;
    return count >= this.tokenThreshold;
  }

  /**
   * Invalidate the cached token count (e.g., after summarization trims messages).
   */
  async invalidateConversationTokenCount(conversationId: string): Promise<void> {
    const key = REDIS_KEYS.TOKEN_COUNT(conversationId);
    await this.redis.del(key);
  }
}
