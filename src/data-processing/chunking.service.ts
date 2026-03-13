import { Injectable, Logger } from '@nestjs/common';
import { TokenCounterService } from '../token-counter/token-counter.service';
import {
  ContentBlock,
  ContentBlockType,
  DocumentChunk,
  ParsedDocument,
} from './interfaces/document.interface';

export interface ChunkingOptions {
  max_chunk_tokens?: number;
  overlap_tokens?: number;
  preserve_tables?: boolean;
  preserve_code_blocks?: boolean;
}

const DEFAULT_OPTIONS: Required<ChunkingOptions> = {
  max_chunk_tokens: 512,
  overlap_tokens: 50,
  preserve_tables: true,
  preserve_code_blocks: true,
};

/**
 * Structure-aware chunking service that:
 * - Preserves tables and code blocks intact (Table Preserver)
 * - Segments by headings for topical coherence (Heading Detector)
 * - Detects semantic boundaries to avoid mid-thought splits (Boundary Detector)
 */
@Injectable()
export class ChunkingService {
  private readonly logger = new Logger(ChunkingService.name);

  constructor(private readonly tokenCounter: TokenCounterService) {}

  /**
   * Chunk a parsed document into semantically coherent pieces.
   */
  chunk(doc: ParsedDocument, options?: ChunkingOptions): DocumentChunk[] {
    const opts = { ...DEFAULT_OPTIONS, ...options };

    if (doc.content_blocks.length === 0) {
      // Fallback: simple token-based chunking on raw text
      return this.fallbackChunk(doc, opts);
    }

    // Step 1: Group blocks by heading sections
    const sections = this.groupByHeadings(doc.content_blocks);

    // Step 2: Chunk each section respecting boundaries
    const chunks: DocumentChunk[] = [];
    let chunkIndex = 0;

    for (const section of sections) {
      const sectionChunks = this.chunkSection(
        section.heading,
        section.blocks,
        opts,
        doc.metadata.file_name,
        chunkIndex,
      );
      chunks.push(...sectionChunks);
      chunkIndex += sectionChunks.length;
    }

    this.logger.debug(
      `Chunked ${doc.metadata.file_name}: ${chunks.length} chunks from ${doc.content_blocks.length} blocks`,
    );

    return chunks;
  }

  // ─── Heading Detector ────────────────────────────────────

  /**
   * Group content blocks into sections based on headings.
   */
  private groupByHeadings(
    blocks: ContentBlock[],
  ): Array<{ heading: string | undefined; blocks: ContentBlock[] }> {
    const sections: Array<{ heading: string | undefined; blocks: ContentBlock[] }> = [];
    let currentSection: { heading: string | undefined; blocks: ContentBlock[] } = {
      heading: undefined,
      blocks: [],
    };

    for (const block of blocks) {
      if (block.type === ContentBlockType.HEADING) {
        // Start a new section if current one has content
        if (currentSection.blocks.length > 0) {
          sections.push(currentSection);
        }
        currentSection = { heading: block.content, blocks: [] };
      } else {
        currentSection.blocks.push(block);
      }
    }

    // Push the last section
    if (currentSection.blocks.length > 0 || currentSection.heading) {
      sections.push(currentSection);
    }

    return sections;
  }

  // ─── Section Chunker (with Table Preserver + Boundary Detector) ──

  private chunkSection(
    headingContext: string | undefined,
    blocks: ContentBlock[],
    opts: Required<ChunkingOptions>,
    fileName: string,
    startIndex: number,
  ): DocumentChunk[] {
    const chunks: DocumentChunk[] = [];
    let currentContent = '';
    let currentTokens = 0;
    let currentBlockTypes: ContentBlockType[] = [];
    let currentStartPos = blocks[0]?.metadata.position ?? 0;
    let hasTable = false;

    const flushChunk = () => {
      if (currentContent.trim()) {
        chunks.push({
          content: currentContent.trim(),
          token_count: currentTokens,
          chunk_index: startIndex + chunks.length,
          metadata: {
            source_file: fileName,
            block_types: [...new Set(currentBlockTypes)],
            start_position: currentStartPos,
            end_position: blocks[blocks.length - 1]?.metadata.position ?? currentStartPos,
            has_table: hasTable,
            heading_context: headingContext,
          },
        });
      }
      currentContent = '';
      currentTokens = 0;
      currentBlockTypes = [];
      hasTable = false;
    };

    for (const block of blocks) {
      const blockTokens = this.tokenCounter.countTokens(block.content);

      // Table Preserver: keep tables intact even if they exceed chunk size
      if (block.type === ContentBlockType.TABLE && opts.preserve_tables) {
        // Flush current content before table
        if (currentContent.trim()) {
          flushChunk();
        }

        // Table gets its own chunk
        currentStartPos = block.metadata.position;
        chunks.push({
          content: block.content,
          token_count: blockTokens,
          chunk_index: startIndex + chunks.length,
          metadata: {
            source_file: fileName,
            block_types: [ContentBlockType.TABLE],
            start_position: block.metadata.position,
            end_position: block.metadata.position,
            has_table: true,
            heading_context: headingContext,
          },
        });
        continue;
      }

      // Code Block Preserver: keep code blocks intact
      if (block.type === ContentBlockType.CODE && opts.preserve_code_blocks) {
        if (currentContent.trim()) {
          flushChunk();
        }

        currentStartPos = block.metadata.position;
        chunks.push({
          content: block.content,
          token_count: blockTokens,
          chunk_index: startIndex + chunks.length,
          metadata: {
            source_file: fileName,
            block_types: [ContentBlockType.CODE],
            start_position: block.metadata.position,
            end_position: block.metadata.position,
            has_table: false,
            heading_context: headingContext,
          },
        });
        continue;
      }

      // Boundary Detector: check if adding this block exceeds the limit
      if (currentTokens + blockTokens > opts.max_chunk_tokens && currentContent.trim()) {
        flushChunk();
        currentStartPos = block.metadata.position;
      }

      // If a single block exceeds max tokens, split it at sentence boundaries
      if (blockTokens > opts.max_chunk_tokens) {
        const subChunks = this.splitAtSentenceBoundaries(
          block.content,
          opts.max_chunk_tokens,
          opts.overlap_tokens,
        );
        for (const sub of subChunks) {
          chunks.push({
            content: sub,
            token_count: this.tokenCounter.countTokens(sub),
            chunk_index: startIndex + chunks.length,
            metadata: {
              source_file: fileName,
              block_types: [block.type],
              start_position: block.metadata.position,
              end_position: block.metadata.position,
              has_table: false,
              heading_context: headingContext,
            },
          });
        }
        continue;
      }

      // Accumulate into current chunk
      if (currentContent) {
        currentContent += '\n\n' + block.content;
      } else {
        currentContent = block.content;
        currentStartPos = block.metadata.position;
      }
      currentTokens += blockTokens;
      currentBlockTypes.push(block.type);
      if (block.type === ContentBlockType.TABLE) hasTable = true;
    }

    // Flush remaining content
    flushChunk();

    return chunks;
  }

  // ─── Boundary Detector ───────────────────────────────────

  /**
   * Split text at sentence boundaries to avoid breaking mid-thought.
   * Uses overlap for context continuity.
   */
  private splitAtSentenceBoundaries(
    text: string,
    maxTokens: number,
    overlapTokens: number,
  ): string[] {
    // Split into sentences
    const sentences = text.match(/[^.!?]+[.!?]+\s*/g) || [text];
    const chunks: string[] = [];
    let current = '';
    let currentTokens = 0;

    for (const sentence of sentences) {
      const sentenceTokens = this.tokenCounter.countTokens(sentence);

      if (currentTokens + sentenceTokens > maxTokens && current) {
        chunks.push(current.trim());

        // Create overlap: take last few tokens worth of sentences
        const overlapText = this.getOverlapText(current, overlapTokens);
        current = overlapText + sentence;
        currentTokens = this.tokenCounter.countTokens(current);
      } else {
        current += sentence;
        currentTokens += sentenceTokens;
      }
    }

    if (current.trim()) {
      chunks.push(current.trim());
    }

    return chunks;
  }

  private getOverlapText(text: string, overlapTokens: number): string {
    if (overlapTokens === 0) return '';

    const sentences = text.match(/[^.!?]+[.!?]+\s*/g) || [];
    let overlap = '';
    let tokens = 0;

    for (let i = sentences.length - 1; i >= 0; i--) {
      const sentTokens = this.tokenCounter.countTokens(sentences[i]);
      if (tokens + sentTokens > overlapTokens) break;
      overlap = sentences[i] + overlap;
      tokens += sentTokens;
    }

    return overlap;
  }

  // ─── Fallback ────────────────────────────────────────────

  private fallbackChunk(
    doc: ParsedDocument,
    opts: Required<ChunkingOptions>,
  ): DocumentChunk[] {
    return this.splitAtSentenceBoundaries(
      doc.raw_text,
      opts.max_chunk_tokens,
      opts.overlap_tokens,
    ).map((content, index) => ({
      content,
      token_count: this.tokenCounter.countTokens(content),
      chunk_index: index,
      metadata: {
        source_file: doc.metadata.file_name,
        block_types: [ContentBlockType.PARAGRAPH],
        start_position: 0,
        end_position: 0,
        has_table: false,
      },
    }));
  }
}
