import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { Embedding } from '../database/entities/embedding.entity';
import { Message } from '../database/entities/message.entity';
import { withRetry } from '../common/utils/retry.util';
import {
  MemoryTier,
  IMemoryTierProvider,
  IMemoryResult,
} from '../common/interfaces/memory-tier.interface';
import { IMessage } from '../common/interfaces/message.interface';

@Injectable()
export class EmbeddingService implements IMemoryTierProvider {
  readonly tier = MemoryTier.VECTOR;

  private readonly logger = new Logger(EmbeddingService.name);
  private readonly ollamaBaseUrl: string;
  private readonly embeddingModel: string;

  constructor(
    @InjectRepository(Embedding)
    private readonly embeddingRepo: Repository<Embedding>,
    @InjectRepository(Message)
    private readonly messageRepo: Repository<Message>,
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
  ) {
    this.ollamaBaseUrl = this.configService.get<string>(
      'ollama.baseUrl',
      'http://localhost:11434',
    );
    this.embeddingModel = this.configService.get<string>(
      'ollama.embeddingModel',
      'nomic-embed-text',
    );
  }

  /**
   * Generate an embedding vector for a single text string via Ollama.
   */
  async generateEmbedding(text: string): Promise<number[]> {
    const trimmed = text?.trim();
    if (!trimmed) {
      throw new Error('Cannot generate embedding for empty text');
    }

    return withRetry(
      async () => {
        const response = await axios.post(
          `${this.ollamaBaseUrl}/api/embed`,
          { model: this.embeddingModel, input: trimmed },
          { timeout: 30000 },
        );
        return response.data.embeddings[0];
      },
      { maxRetries: 3, baseDelayMs: 500 },
    );
  }

  /**
   * Generate embeddings for multiple texts via Ollama.
   */
  async generateEmbeddingsBatch(texts: string[]): Promise<number[][]> {
    const trimmed = texts.map((t) => t?.trim()).filter(Boolean);
    if (!trimmed.length) {
      return [];
    }

    return withRetry(
      async () => {
        const response = await axios.post(
          `${this.ollamaBaseUrl}/api/embed`,
          { model: this.embeddingModel, input: trimmed },
          { timeout: 60000 },
        );
        return response.data.embeddings;
      },
      { maxRetries: 3, baseDelayMs: 500 },
    );
  }

  /**
   * Store a message embedding. Implements IMemoryTierProvider.store().
   * Generates the embedding via Ollama and inserts with raw SQL for pgvector support.
   */
  async store(conversationId: string, message: IMessage): Promise<void> {
    const existing = await this.embeddingRepo.findOne({
      where: { message_id: message.id },
    });
    if (existing) return;

    try {
      const vector = await this.generateEmbedding(message.content);
      await this.saveEmbedding(message.id, vector);
    } catch (error) {
      this.logger.error(
        `Failed to generate/store embedding for message ${message.id}: ${error}`,
      );
      throw error;
    }
  }

  /**
   * Save a pre-computed embedding vector for a message using raw SQL (pgvector).
   */
  async saveEmbedding(messageId: string, vector: number[]): Promise<Embedding> {
    const vectorStr = `[${vector.join(',')}]`;

    // Insert the metadata row first
    const embedding = this.embeddingRepo.create({
      message_id: messageId,
      model: this.embeddingModel,
    });
    const saved = await this.embeddingRepo.save(embedding);

    // Update the vector column via raw SQL (pgvector type)
    await this.dataSource.query(
      `UPDATE embeddings SET vector = $1::vector WHERE id = $2`,
      [vectorStr, saved.id],
    );

    return saved;
  }

  /**
   * Retrieve semantically similar messages within a token budget.
   * Uses cosine distance (<=> operator) for similarity search.
   */
  async retrieve(
    conversationId: string,
    query: string,
    tokenBudget: number,
  ): Promise<IMemoryResult[]> {
    // Skip vector search if no query provided or budget is zero
    if (!query || !query.trim() || tokenBudget <= 0) {
      return [];
    }

    let queryVector: number[];
    try {
      queryVector = await this.generateEmbedding(query);
    } catch (error) {
      this.logger.warn(`Embedding generation failed for vector retrieval: ${error}`);
      return [];
    }

    if (!queryVector || !Array.isArray(queryVector)) {
      this.logger.warn('generateEmbedding returned invalid result, skipping vector retrieval');
      return [];
    }

    const vectorStr = `[${queryVector.join(',')}]`;

    // Cosine similarity search: fetch candidates ordered by distance
    const rows: Array<{
      embedding_id: string;
      message_id: string;
      content: string;
      token_count: number;
      role: string;
      created_at: Date;
      distance: number;
    }> = await this.dataSource.query(
      `SELECT
        e.id AS embedding_id,
        m.id AS message_id,
        m.content,
        m.token_count,
        m.role,
        m.created_at,
        (e.vector <=> $1::vector) AS distance
      FROM embeddings e
      JOIN messages m ON m.id = e.message_id
      WHERE m.conversation_id = $2
        AND m.deleted_at IS NULL
      ORDER BY distance ASC
      LIMIT 20`,
      [vectorStr, conversationId],
    );

    // Collect results within token budget
    const results: IMemoryResult[] = [];
    let remaining = tokenBudget;

    for (const row of rows) {
      if (row.token_count > remaining) continue;

      results.push({
        content: row.content,
        source: MemoryTier.VECTOR,
        token_count: row.token_count,
        relevance_score: 1 - row.distance, // cosine similarity = 1 - cosine distance
        timestamp: new Date(row.created_at),
        message_id: row.message_id,
        role: row.role,
      });

      remaining -= row.token_count;
    }

    return results;
  }

  /**
   * Generate and store embeddings for multiple messages in batch.
   */
  async storeBatch(messages: IMessage[]): Promise<void> {
    // Filter out messages that already have embeddings
    const messageIds = messages.map((m) => m.id);
    const existing = await this.embeddingRepo
      .createQueryBuilder('e')
      .where('e.message_id IN (:...ids)', { ids: messageIds })
      .getMany();
    const existingIds = new Set(existing.map((e) => e.message_id));
    const toEmbed = messages.filter((m) => !existingIds.has(m.id));

    if (!toEmbed.length) return;

    try {
      const vectors = await this.generateEmbeddingsBatch(
        toEmbed.map((m) => m.content),
      );

      for (let i = 0; i < toEmbed.length; i++) {
        await this.saveEmbedding(toEmbed[i].id, vectors[i]);
      }
    } catch (error) {
      this.logger.error(`Batch embedding failed: ${error}`);
      throw error;
    }
  }

  /**
   * Check if a message already has an embedding.
   */
  async hasEmbedding(messageId: string): Promise<boolean> {
    const count = await this.embeddingRepo.count({ where: { message_id: messageId } });
    return count > 0;
  }
}
