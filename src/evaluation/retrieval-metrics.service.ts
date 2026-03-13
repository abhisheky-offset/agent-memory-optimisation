import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { RetrievalMetrics } from './interfaces/evaluation.interface';

const RELEVANCE_PROMPT = `You are a retrieval quality evaluator. Given a user query and a list of retrieved context chunks, evaluate how relevant each chunk is to answering the query.

For each chunk, assign a relevance score from 0.0 to 1.0:
- 1.0: Directly answers or is essential to answering the query
- 0.7-0.9: Highly relevant, contains useful context
- 0.4-0.6: Somewhat relevant, tangentially related
- 0.1-0.3: Barely relevant, mostly noise
- 0.0: Completely irrelevant

Respond ONLY with valid JSON (no markdown, no extra text):
{"scores": [0.0, 0.0, ...], "reasoning": "brief explanation"}`;

@Injectable()
export class RetrievalMetricsService {
  private readonly logger = new Logger(RetrievalMetricsService.name);
  private readonly ollamaBaseUrl: string;
  private readonly chatModel: string;

  constructor(private readonly configService: ConfigService) {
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
   * Compute retrieval quality metrics using LLM-based relevance scoring.
   *
   * @param query The user's query
   * @param retrievedChunks The chunks retrieved by the system
   * @param relevanceThreshold Score above which a chunk is considered "relevant" (default 0.5)
   * @param totalRelevantEstimate Optional: estimated total relevant docs in corpus (for recall)
   */
  async evaluate(
    query: string,
    retrievedChunks: string[],
    relevanceThreshold = 0.5,
    totalRelevantEstimate?: number,
  ): Promise<RetrievalMetrics> {
    if (retrievedChunks.length === 0) {
      return this.emptyMetrics();
    }

    // Get relevance scores from LLM
    const scores = await this.scoreRelevance(query, retrievedChunks);

    // Calculate metrics
    const relevantRetrieved = scores.filter((s) => s >= relevanceThreshold).length;
    const totalRetrieved = retrievedChunks.length;

    // Precision: fraction of retrieved that are relevant
    const precision = totalRetrieved > 0 ? relevantRetrieved / totalRetrieved : 0;

    // Recall: fraction of total relevant that were retrieved
    // If totalRelevantEstimate not provided, use relevantRetrieved as estimate (optimistic)
    const totalRelevant = totalRelevantEstimate ?? relevantRetrieved;
    const recall = totalRelevant > 0 ? relevantRetrieved / totalRelevant : 0;

    // F1 score
    const f1 = precision + recall > 0
      ? (2 * precision * recall) / (precision + recall)
      : 0;

    // Mean Reciprocal Rank: 1 / rank of first relevant result
    const firstRelevantIdx = scores.findIndex((s) => s >= relevanceThreshold);
    const mrr = firstRelevantIdx >= 0 ? 1 / (firstRelevantIdx + 1) : 0;

    // Context relevance: average relevance score across all retrieved
    const contextRelevance = scores.length > 0
      ? scores.reduce((a, b) => a + b, 0) / scores.length
      : 0;

    return {
      precision: Math.round(precision * 1000) / 1000,
      recall: Math.round(recall * 1000) / 1000,
      f1_score: Math.round(f1 * 1000) / 1000,
      mean_reciprocal_rank: Math.round(mrr * 1000) / 1000,
      context_relevance: Math.round(contextRelevance * 1000) / 1000,
      details: {
        total_retrieved: totalRetrieved,
        relevant_retrieved: relevantRetrieved,
        total_relevant: totalRelevant,
      },
    };
  }

  /**
   * Score relevance of each chunk using LLM.
   */
  private async scoreRelevance(
    query: string,
    chunks: string[],
  ): Promise<number[]> {
    try {
      const userPrompt = `**Query:** ${query}\n\n**Retrieved Chunks:**\n${chunks.map((c, i) => `[Chunk ${i + 1}]: ${c.substring(0, 500)}`).join('\n\n')}`;

      const response = await axios.post(
        `${this.ollamaBaseUrl}/api/chat`,
        {
          model: this.chatModel,
          messages: [
            { role: 'system', content: RELEVANCE_PROMPT },
            { role: 'user', content: userPrompt },
          ],
          stream: false,
          options: { temperature: 0.1 },
        },
        { timeout: 60000 },
      );

      const raw = response.data.message?.content ?? '{}';
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return chunks.map(() => 0);

      const parsed = JSON.parse(jsonMatch[0]);
      if (!Array.isArray(parsed.scores)) return chunks.map(() => 0);

      // Ensure we have a score for each chunk, clamped 0-1
      return chunks.map((_, i) => {
        const score = Number(parsed.scores[i]) || 0;
        return Math.min(1, Math.max(0, score));
      });
    } catch (error) {
      this.logger.error(`Relevance scoring failed: ${error.message}`);
      return chunks.map(() => 0);
    }
  }

  private emptyMetrics(): RetrievalMetrics {
    return {
      precision: 0,
      recall: 0,
      f1_score: 0,
      mean_reciprocal_rank: 0,
      context_relevance: 0,
      details: { total_retrieved: 0, relevant_retrieved: 0, total_relevant: 0 },
    };
  }
}
