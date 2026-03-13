import { Injectable, Logger } from '@nestjs/common';
import { DocumentParserService } from '../data-processing/document-parser.service';
import { StructureAnalyzerService } from '../data-processing/structure-analyzer.service';
import { ChunkingService } from '../data-processing/chunking.service';
import { KeywordExtractorService } from '../data-processing/keyword-extractor.service';
import { QuestionGeneratorService } from '../data-processing/question-generator.service';
import { ConversationService } from '../conversation/conversation.service';
import { EmbeddingService } from '../embedding/embedding.service';
import { TokenCounterService } from '../token-counter/token-counter.service';
import { DataSourceType, IngestionResult } from './interfaces/ingestion.interface';

@Injectable()
export class DocumentIngestionService {
  private readonly logger = new Logger(DocumentIngestionService.name);

  constructor(
    private readonly parser: DocumentParserService,
    private readonly analyzer: StructureAnalyzerService,
    private readonly chunker: ChunkingService,
    private readonly keywordExtractor: KeywordExtractorService,
    private readonly questionGenerator: QuestionGeneratorService,
    private readonly conversationService: ConversationService,
    private readonly embeddingService: EmbeddingService,
    private readonly tokenCounter: TokenCounterService,
  ) {}

  /**
   * Ingest a document (PDF, DOCX, TXT, MD) into a conversation's memory.
   * Parses → analyzes → chunks → extracts metadata → stores as messages with embeddings.
   */
  async ingest(
    conversationId: string,
    buffer: Buffer,
    fileName: string,
    options?: { max_chunk_tokens?: number; extract_keywords?: boolean; generate_questions?: boolean },
  ): Promise<IngestionResult> {
    // 1. Parse document
    const parsed = await this.parser.parse(buffer, fileName);
    const analyzed = this.analyzer.analyze(parsed);

    // 2. Chunk
    const chunks = this.chunker.chunk(analyzed, {
      max_chunk_tokens: options?.max_chunk_tokens ?? 512,
    });

    this.logger.log(
      `Ingesting ${fileName}: ${chunks.length} chunks from ${analyzed.content_blocks.length} blocks`,
    );

    // 3. Extract metadata in parallel
    const chunkTexts = chunks.map((c) => c.content);
    const [keywords, questions] = await Promise.all([
      options?.extract_keywords !== false
        ? this.keywordExtractor.extractBatch(chunkTexts)
        : Promise.resolve(chunkTexts.map(() => [] as string[])),
      options?.generate_questions !== false
        ? this.questionGenerator.generateBatch(chunkTexts)
        : Promise.resolve(chunkTexts.map(() => [] as string[])),
    ]);

    // 4. Store each chunk as a system message and generate embedding
    let embeddingsStored = 0;

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const chunkKeywords = keywords[i] || [];
      const chunkQuestions = questions[i] || [];

      // Build enriched content: original + questions for HyDE
      const enrichedContent = chunkQuestions.length > 0
        ? `${chunk.content}\n\n[Related questions: ${chunkQuestions.join(' | ')}]`
        : chunk.content;

      const tokenCount = this.tokenCounter.countTokens(enrichedContent);

      const message = await this.conversationService.addMessage(conversationId, {
        role: 'system' as any,
        content: enrichedContent,
        token_count: tokenCount,
        metadata: {
          source: 'document-ingestion',
          source_type: DataSourceType.DOCUMENT,
          file_name: fileName,
          chunk_index: chunk.chunk_index,
          block_types: chunk.metadata.block_types,
          heading_context: chunk.metadata.heading_context,
          has_table: chunk.metadata.has_table,
          keywords: chunkKeywords,
          questions: chunkQuestions,
        },
      });

      // Store embedding
      try {
        await this.embeddingService.store(conversationId, {
          id: message.id,
          conversation_id: conversationId,
          role: message.role,
          content: enrichedContent,
          token_count: tokenCount,
          created_at: message.created_at,
        });
        embeddingsStored++;
      } catch (err) {
        this.logger.warn(`Embedding failed for chunk ${i}: ${err.message}`);
      }
    }

    this.logger.log(
      `Ingested ${fileName}: ${chunks.length} chunks, ${embeddingsStored} embeddings`,
    );

    return {
      source_type: DataSourceType.DOCUMENT,
      file_name: fileName,
      chunks_created: chunks.length,
      embeddings_stored: embeddingsStored,
      metadata: {
        document_type: analyzed.metadata.document_type,
        word_count: analyzed.metadata.word_count,
        page_count: analyzed.metadata.page_count,
        block_count: analyzed.content_blocks.length,
      },
    };
  }
}
