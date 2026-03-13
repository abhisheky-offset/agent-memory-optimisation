import { Injectable, Inject, Logger } from '@nestjs/common';
import Redis from 'ioredis';
import { v4 as uuid } from 'uuid';
import { REDIS_CLIENT } from '../redis/redis.module';
import { AgentMessage } from './interfaces/multi-agent.interface';

const CHANNEL_PREFIX = 'agent:channel:';
const INBOX_PREFIX = 'agent:inbox:';
const SHARED_CTX_PREFIX = 'agent:shared:';
const MESSAGE_TTL = 60 * 60 * 4; // 4 hours
const SHARED_CTX_TTL = 60 * 60 * 24; // 24 hours

@Injectable()
export class AgentCommunicationService {
  private readonly logger = new Logger(AgentCommunicationService.name);

  constructor(
    @Inject(REDIS_CLIENT)
    private readonly redis: Redis,
  ) {}

  /**
   * Send a direct message from one agent to another.
   */
  async sendMessage(
    fromAgent: string,
    toAgent: string,
    type: AgentMessage['type'],
    payload: any,
    options?: { channel?: string; correlation_id?: string },
  ): Promise<AgentMessage> {
    const message: AgentMessage = {
      id: uuid(),
      from_agent: fromAgent,
      to_agent: toAgent,
      type,
      channel: options?.channel ?? 'default',
      payload,
      timestamp: new Date(),
      correlation_id: options?.correlation_id,
    };

    // Push to recipient's inbox (sorted set by timestamp)
    const inboxKey = `${INBOX_PREFIX}${toAgent}`;
    await this.redis.zadd(
      inboxKey,
      message.timestamp.getTime(),
      JSON.stringify(message),
    );
    await this.redis.expire(inboxKey, MESSAGE_TTL);

    // Also push to channel for broadcast subscribers
    const channelKey = `${CHANNEL_PREFIX}${message.channel}`;
    await this.redis.zadd(
      channelKey,
      message.timestamp.getTime(),
      JSON.stringify(message),
    );
    await this.redis.expire(channelKey, MESSAGE_TTL);

    this.logger.debug(
      `Message sent: ${fromAgent} → ${toAgent} [${type}] on channel ${message.channel}`,
    );

    return message;
  }

  /**
   * Broadcast a message to a channel (all subscribed agents).
   */
  async broadcast(
    fromAgent: string,
    channel: string,
    payload: any,
    options?: { correlation_id?: string },
  ): Promise<AgentMessage> {
    return this.sendMessage(fromAgent, '*', 'broadcast', payload, {
      channel,
      correlation_id: options?.correlation_id,
    });
  }

  /**
   * Read messages from an agent's inbox.
   */
  async getInbox(
    agentId: string,
    options?: { since?: Date; limit?: number },
  ): Promise<AgentMessage[]> {
    const inboxKey = `${INBOX_PREFIX}${agentId}`;
    const since = options?.since?.getTime() ?? 0;
    const limit = options?.limit ?? 50;

    const rawMessages = await this.redis.zrangebyscore(
      inboxKey,
      since,
      '+inf',
      'LIMIT',
      0,
      limit,
    );

    return rawMessages.map((raw) => JSON.parse(raw));
  }

  /**
   * Read messages from a channel.
   */
  async getChannelMessages(
    channel: string,
    options?: { since?: Date; limit?: number },
  ): Promise<AgentMessage[]> {
    const channelKey = `${CHANNEL_PREFIX}${channel}`;
    const since = options?.since?.getTime() ?? 0;
    const limit = options?.limit ?? 50;

    const rawMessages = await this.redis.zrangebyscore(
      channelKey,
      since,
      '+inf',
      'LIMIT',
      0,
      limit,
    );

    return rawMessages.map((raw) => JSON.parse(raw));
  }

  /**
   * Clear an agent's inbox (after processing).
   */
  async clearInbox(agentId: string, upTo?: Date): Promise<number> {
    const inboxKey = `${INBOX_PREFIX}${agentId}`;
    if (upTo) {
      return this.redis.zremrangebyscore(inboxKey, 0, upTo.getTime());
    }
    const count = await this.redis.zcard(inboxKey);
    await this.redis.del(inboxKey);
    return count;
  }

  // ─── Shared Context ───────────────────────────────────────

  /**
   * Set shared context that multiple agents can read.
   */
  async setSharedContext(
    contextId: string,
    key: string,
    value: any,
  ): Promise<void> {
    const redisKey = `${SHARED_CTX_PREFIX}${contextId}`;
    await this.redis.hset(redisKey, key, JSON.stringify(value));
    await this.redis.expire(redisKey, SHARED_CTX_TTL);
  }

  /**
   * Get a specific field from shared context.
   */
  async getSharedContext(contextId: string, key: string): Promise<any> {
    const redisKey = `${SHARED_CTX_PREFIX}${contextId}`;
    const raw = await this.redis.hget(redisKey, key);
    if (!raw) return null;
    return JSON.parse(raw);
  }

  /**
   * Get all shared context for a context ID.
   */
  async getAllSharedContext(
    contextId: string,
  ): Promise<Record<string, any>> {
    const redisKey = `${SHARED_CTX_PREFIX}${contextId}`;
    const raw = await this.redis.hgetall(redisKey);

    const result: Record<string, any> = {};
    for (const [key, value] of Object.entries(raw)) {
      try {
        result[key] = JSON.parse(value);
      } catch {
        result[key] = value;
      }
    }
    return result;
  }

  /**
   * Delete shared context.
   */
  async deleteSharedContext(contextId: string): Promise<void> {
    await this.redis.del(`${SHARED_CTX_PREFIX}${contextId}`);
  }

  /**
   * Get inbox size for an agent.
   */
  async getInboxSize(agentId: string): Promise<number> {
    return this.redis.zcard(`${INBOX_PREFIX}${agentId}`);
  }
}
