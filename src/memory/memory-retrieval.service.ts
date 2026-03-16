import { Injectable, Logger } from '@nestjs/common';
import { STMService } from '../stm/stm.service';
import { EmbeddingService } from '../embedding/embedding.service';
import { SummarizationService } from '../summarization/summarization.service';
import { TokenCounterService } from '../token-counter/token-counter.service';
import { IMemoryResult } from '../common/interfaces/memory-tier.interface';
import { ITokenAllocation } from '../common/interfaces/token-budget.interface';

export interface MemoryContext {
  stm: IMemoryResult[];
  summaries: IMemoryResult[];
  vector_results: IMemoryResult[];
  token_budget: ITokenAllocation;
  totalTokensUsed: number;
}

@Injectable()
export class MemoryRetrievalService {
  private readonly logger = new Logger(MemoryRetrievalService.name);

  constructor(
    private readonly stmService: STMService,
    private readonly embeddingService: EmbeddingService,
    private readonly summarizationService: SummarizationService,
    private readonly tokenCounter: TokenCounterService,
  ) {}

  /**
   * Assemble the best possible context for an AI agent from all memory tiers,
   * fitted within the token budget.
   *
   * Flow:
   * 1. Allocate budget across tiers (STM 40%, Summary 20%, Vector 30%, System 10%)
   * 2. Retrieve from each tier in parallel
   * 3. If any tier underuses its budget, redistribute the remainder
   * 4. Return combined context
   */
  async retrieveContext(
    conversationId: string,
    query: string,
  ): Promise<MemoryContext> {
    const token_budget = this.tokenCounter.allocateBudget();

    // Phase 1: Retrieve from all three tiers in parallel
    const [stmResults, summaryResults, vectorResults] = await Promise.all([
      this.stmService.retrieve(conversationId, query, token_budget.stm),
      this.summarizationService.retrieve(conversationId, query, token_budget.summary),
      this.embeddingService.retrieve(conversationId, query, token_budget.vector),
    ]);

    const stmUsed = this.sumTokens(stmResults);
    const summaryUsed = this.sumTokens(summaryResults);
    const vectorUsed = this.sumTokens(vectorResults);

    // Phase 2: Redistribute unused budget
    const stmRemaining = token_budget.stm - stmUsed;
    const summaryRemaining = token_budget.summary - summaryUsed;
    const vectorRemaining = token_budget.vector - vectorUsed;
    const surplus = stmRemaining + summaryRemaining + vectorRemaining;

    let finalStm = stmResults;
    let finalSummaries = summaryResults;
    let finalVectors = vectorResults;

    if (surplus > 50) {
      // Give surplus to vectors first (most likely to have extra relevant content),
      // then summaries
      if (vectorRemaining < surplus && stmRemaining + summaryRemaining > 0) {
        const extraVectors = await this.embeddingService.retrieve(
          conversationId,
          query,
          vectorUsed + surplus,
        );
        if (this.sumTokens(extraVectors) > vectorUsed) {
          finalVectors = extraVectors;
        }
      }
    }

    const totalTokensUsed =
      this.sumTokens(finalStm) +
      this.sumTokens(finalSummaries) +
      this.sumTokens(finalVectors);

    this.logger.debug(
      `Memory retrieval for ${conversationId}: STM=${this.sumTokens(finalStm)}, ` +
      `Summary=${this.sumTokens(finalSummaries)}, Vector=${this.sumTokens(finalVectors)}, ` +
      `Total=${totalTokensUsed}/${token_budget.total}`,
    );

    return {
      stm: finalStm,
      summaries: finalSummaries,
      vector_results: finalVectors,
      token_budget,
      totalTokensUsed,
    };
  }

  /**
   * Retrieve context and format it as a single string ready for an LLM prompt.
   */
  async retrieveFormattedContext(
    conversationId: string,
    query: string,
  ): Promise<{ context: string; meta: MemoryContext }> {
    const meta = await this.retrieveContext(conversationId, query);
    const sections: string[] = [];

    if (meta.summaries.length > 0) {
      sections.push(
        '## Previous Context\n' +
        meta.summaries.map((s) => s.content).join('\n\n'),
      );
    }

    if (meta.vector_results.length > 0) {
      sections.push(
        '## Relevant Past Messages\n' +
        meta.vector_results.map((v) => v.content).join('\n'),
      );
    }

    if (meta.stm.length > 0) {
      sections.push(
        '## Recent Conversation\n' +
        meta.stm.map((m) => m.content).join('\n'),
      );
    }

    return {
      context: sections.join('\n\n'),
      meta,
    };
  }

  /**
   * Check if a conversation needs summarization, and trigger it if so.
   * Returns the summary if one was created.
   */
  async checkAndSummarize(conversationId: string): Promise<boolean> {
    const needsSummary = await this.summarizationService.needsSummarization(conversationId);
    if (!needsSummary) return false;

    await this.summarizationService.summarizeConversation(conversationId);
    return true;
  }

  private sumTokens(results: IMemoryResult[]): number {
    return results.reduce((sum, r) => sum + r.token_count, 0);
  }
}
