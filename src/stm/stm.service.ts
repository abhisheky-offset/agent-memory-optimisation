import { Injectable, Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { REDIS_CLIENT } from '../redis/redis.module';
import { REDIS_KEYS, REDIS_TTL } from '../common/constants/redis-keys';
import {
  MemoryTier,
  IMemoryTierProvider,
  IMemoryResult,
} from '../common/interfaces/memory-tier.interface';
import { IMessage } from '../common/interfaces/message.interface';

@Injectable()
export class STMService implements IMemoryTierProvider {
  readonly tier = MemoryTier.SHORT_TERM;

  private readonly windowSize: number;
  private readonly ttlSeconds: number;

  constructor(
    @Inject(REDIS_CLIENT)
    private readonly redis: Redis,
    private readonly configService: ConfigService,
  ) {
    this.windowSize = this.configService.get<number>('memory.stmWindowSize', 10);
    this.ttlSeconds = this.configService.get<number>('memory.stmTtlSeconds', REDIS_TTL.STM);
  }

  /**
   * Store a message in the STM sliding window.
   * Pushes to the right of the Redis list, trims to windowSize, and refreshes TTL.
   */
  async store(conversationId: string, message: IMessage): Promise<void> {
    const key = REDIS_KEYS.STM_MESSAGES(conversationId);
    const serialized = JSON.stringify(message);

    const pipeline = this.redis.pipeline();
    pipeline.rpush(key, serialized);
    pipeline.ltrim(key, -this.windowSize, -1);
    pipeline.expire(key, this.ttlSeconds);
    await pipeline.exec();
  }

  /**
   * Retrieve recent messages from STM within the given token budget.
   * Returns messages newest-first, stopping when budget is exhausted.
   */
  async retrieve(
    conversationId: string,
    _query: string,
    tokenBudget: number,
  ): Promise<IMemoryResult[]> {
    const key = REDIS_KEYS.STM_MESSAGES(conversationId);
    const raw = await this.redis.lrange(key, 0, -1);

    if (!raw.length) return [];

    const messages: IMessage[] = raw.map((item) => JSON.parse(item));

    // Walk from newest to oldest, collecting within budget
    const results: IMemoryResult[] = [];
    let remainingBudget = tokenBudget;

    for (let i = messages.length - 1; i >= 0; i--) {
      const msg = messages[i];
      if (msg.token_count > remainingBudget) break;

      results.push({
        content: msg.content,
        source: MemoryTier.SHORT_TERM,
        token_count: msg.token_count,
        timestamp: new Date(msg.created_at),
        message_id: msg.id,
        role: msg.role,
      });

      remainingBudget -= msg.token_count;
    }

    // Reverse so output is chronological (oldest-first)
    return results.reverse();
  }

  /**
   * Get all messages currently in the STM window (chronological order).
   */
  async getAll(conversationId: string): Promise<IMessage[]> {
    const key = REDIS_KEYS.STM_MESSAGES(conversationId);
    const raw = await this.redis.lrange(key, 0, -1);
    return raw.map((item) => JSON.parse(item));
  }

  /**
   * Get the number of messages currently in the STM window.
   */
  async getLength(conversationId: string): Promise<number> {
    const key = REDIS_KEYS.STM_MESSAGES(conversationId);
    return this.redis.llen(key);
  }

  /**
   * Clear the STM window for a conversation.
   */
  async clear(conversationId: string): Promise<void> {
    const key = REDIS_KEYS.STM_MESSAGES(conversationId);
    await this.redis.del(key);
  }
}
