import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { Summary } from '../database/entities/summary.entity';
import { Message } from '../database/entities/message.entity';
import { TokenCounterService } from '../token-counter/token-counter.service';
import {
  MemoryTier,
  IMemoryTierProvider,
  IMemoryResult,
} from '../common/interfaces/memory-tier.interface';
import { IMessage } from '../common/interfaces/message.interface';
import { withRetry } from '../common/utils/retry.util';

interface StructuredSummary {
  intent: string;
  decisions: string[];
  open_tasks: string[];
  context_notes: string[];
  content: string;
}

const SUMMARIZATION_PROMPT = `You are a conversation summarizer for an AI agent memory system.
Given a block of conversation messages, produce a structured JSON summary with these fields:

- "intent": A single sentence describing the user's primary goal in this conversation window.
- "decisions": An array of key decisions that were made (empty array if none).
- "open_tasks": An array of tasks that are still pending or unresolved (empty array if none).
- "context_notes": An array of important context details the agent should remember (empty array if none).
- "content": A concise 2-4 sentence prose summary of the conversation window.

Respond ONLY with valid JSON. No markdown, no code fences.`;

@Injectable()
export class SummarizationService implements IMemoryTierProvider {
  readonly tier = MemoryTier.SUMMARY;

  private readonly logger = new Logger(SummarizationService.name);
  private readonly ollamaBaseUrl: string;
  private readonly chatModel: string;

  constructor(
    @InjectRepository(Summary)
    private readonly summaryRepo: Repository<Summary>,
    @InjectRepository(Message)
    private readonly messageRepo: Repository<Message>,
    private readonly tokenCounter: TokenCounterService,
    private readonly configService: ConfigService,
  ) {
    this.ollamaBaseUrl = this.configService.get<string>(
      'ollama.baseUrl',
      'http://localhost:11434',
    );
    this.chatModel = this.configService.get<string>(
      'ollama.chatModel',
      'llama3.1:latest',
    );
  }

  /**
   * Store is a no-op for summaries — summarization is triggered explicitly
   * via summarizeConversation(), not per-message.
   */
  async store(_conversationId: string, _message: IMessage): Promise<void> {
    // Summaries are generated in bulk, not per-message
  }

  /**
   * Retrieve summaries for a conversation within a token budget.
   * Returns summaries newest-first, collecting within budget.
   */
  async retrieve(
    conversationId: string,
    _query: string,
    tokenBudget: number,
  ): Promise<IMemoryResult[]> {
    const summaries = await this.summaryRepo.find({
      where: { conversation_id: conversationId },
      order: { created_at: 'DESC' },
    });

    const results: IMemoryResult[] = [];
    let remaining = tokenBudget;

    for (const summary of summaries) {
      if (summary.token_count > remaining) continue;

      results.push({
        content: summary.content,
        source: MemoryTier.SUMMARY,
        token_count: summary.token_count,
        timestamp: summary.created_at,
        intent: summary.intent,
        decisions: summary.decisions,
        open_tasks: summary.open_tasks,
        context_notes: summary.context_notes,
      });

      remaining -= summary.token_count;
    }

    return results.reverse(); // chronological order
  }

  /**
   * Summarize unsummarized messages in a conversation.
   * Finds messages after the last summary's to_message_id and compresses them.
   */
  async summarizeConversation(conversationId: string): Promise<Summary | null> {
    // Find the last summary to know where to start
    const lastSummary = await this.summaryRepo.findOne({
      where: { conversation_id: conversationId },
      order: { created_at: 'DESC' },
    });

    // Get unsummarized messages
    const queryBuilder = this.messageRepo
      .createQueryBuilder('m')
      .where('m.conversation_id = :conversationId', { conversationId })
      .orderBy('m.created_at', 'ASC');

    if (lastSummary?.to_message_id) {
      const lastMessage = await this.messageRepo.findOne({
        where: { id: lastSummary.to_message_id },
      });
      if (lastMessage) {
        queryBuilder.andWhere('m.created_at > :after', {
          after: lastMessage.created_at,
        });
      }
    }

    const messages = await queryBuilder.getMany();

    if (messages.length < 2) {
      return null; // Not enough messages to summarize
    }

    // Build conversation text for the LLM
    const conversationText = messages
      .map((m) => `[${m.role}]: ${m.content}`)
      .join('\n');

    const structured = await this.callLLMForSummary(conversationText);

    const tokenCount = this.tokenCounter.countTokens(structured.content);

    const summary = this.summaryRepo.create({
      conversation_id: conversationId,
      intent: structured.intent,
      decisions: structured.decisions,
      open_tasks: structured.open_tasks,
      context_notes: structured.context_notes,
      content: structured.content,
      token_count: tokenCount,
      from_message_id: messages[0].id,
      to_message_id: messages[messages.length - 1].id,
    });

    const saved = await this.summaryRepo.save(summary);

    // Invalidate token cache so it gets recalculated
    await this.tokenCounter.invalidateConversationTokenCount(conversationId);

    this.logger.log(
      `Summarized ${messages.length} messages for conversation ${conversationId}`,
    );

    return saved;
  }

  /**
   * Call the LLM to produce a structured summary via Ollama.
   */
  private async callLLMForSummary(conversationText: string): Promise<StructuredSummary> {
    return withRetry(
      async () => {
        const response = await axios.post(
          `${this.ollamaBaseUrl}/api/chat`,
          {
            model: this.chatModel,
            messages: [
              { role: 'system', content: SUMMARIZATION_PROMPT },
              { role: 'user', content: conversationText },
            ],
            format: 'json',
            stream: false,
            options: { temperature: 0.3 },
          },
        );

        const raw = response.data.message?.content ?? '{}';
        const parsed = JSON.parse(raw) as StructuredSummary;

        return {
          intent: parsed.intent || '',
          decisions: parsed.decisions || [],
          open_tasks: parsed.open_tasks || [],
          context_notes: parsed.context_notes || [],
          content: parsed.content || '',
        };
      },
      { maxRetries: 2, baseDelayMs: 1000 },
    );
  }

  /**
   * Get all summaries for a conversation (chronological).
   */
  async findByConversation(conversationId: string): Promise<Summary[]> {
    return this.summaryRepo.find({
      where: { conversation_id: conversationId },
      order: { created_at: 'ASC' },
    });
  }

  /**
   * Check if a conversation needs summarization based on token threshold.
   */
  async needsSummarization(conversationId: string): Promise<boolean> {
    return this.tokenCounter.isOverThreshold(conversationId);
  }
}
