import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { ConversationService } from '../conversation/conversation.service';
import { EmbeddingService } from '../embedding/embedding.service';
import { TokenCounterService } from '../token-counter/token-counter.service';
import { KeywordExtractorService } from '../data-processing/keyword-extractor.service';
import { DataSourceType, IngestionResult } from './interfaces/ingestion.interface';

/** Language-specific comment and block patterns */
const LANGUAGE_CONFIG: Record<string, {
  extensions: string[];
  line_comment: string;
  block_start?: string;
  block_end?: string;
  function_pattern: RegExp;
  class_pattern: RegExp;
}> = {
  javascript: {
    extensions: ['js', 'jsx', 'mjs'],
    line_comment: '//',
    block_start: '/*',
    block_end: '*/',
    function_pattern: /(?:function\s+\w+|(?:const|let|var)\s+\w+\s*=\s*(?:async\s+)?(?:function|\(.*?\)\s*=>))/g,
    class_pattern: /class\s+\w+/g,
  },
  typescript: {
    extensions: ['ts', 'tsx'],
    line_comment: '//',
    block_start: '/*',
    block_end: '*/',
    function_pattern: /(?:function\s+\w+|(?:const|let|var)\s+\w+\s*(?::\s*\w+)?\s*=\s*(?:async\s+)?(?:function|\(.*?\)\s*=>))/g,
    class_pattern: /(?:class|interface|type|enum)\s+\w+/g,
  },
  python: {
    extensions: ['py'],
    line_comment: '#',
    block_start: '"""',
    block_end: '"""',
    function_pattern: /(?:def|async\s+def)\s+\w+/g,
    class_pattern: /class\s+\w+/g,
  },
  java: {
    extensions: ['java'],
    line_comment: '//',
    block_start: '/*',
    block_end: '*/',
    function_pattern: /(?:public|private|protected|static)?\s*(?:\w+\s+)+\w+\s*\(/g,
    class_pattern: /(?:class|interface|enum)\s+\w+/g,
  },
  go: {
    extensions: ['go'],
    line_comment: '//',
    block_start: '/*',
    block_end: '*/',
    function_pattern: /func\s+(?:\(\w+\s+\*?\w+\)\s+)?\w+/g,
    class_pattern: /type\s+\w+\s+struct/g,
  },
  rust: {
    extensions: ['rs'],
    line_comment: '//',
    block_start: '/*',
    block_end: '*/',
    function_pattern: /(?:pub\s+)?(?:async\s+)?fn\s+\w+/g,
    class_pattern: /(?:pub\s+)?(?:struct|enum|trait|impl)\s+\w+/g,
  },
};

@Injectable()
export class CodeIngestionService {
  private readonly logger = new Logger(CodeIngestionService.name);

  constructor(
    private readonly conversationService: ConversationService,
    private readonly embeddingService: EmbeddingService,
    private readonly tokenCounter: TokenCounterService,
    private readonly keywordExtractor: KeywordExtractorService,
  ) {}

  /**
   * Ingest source code into a conversation's memory.
   * Splits by functions/classes, preserves structure, and extracts identifiers.
   */
  async ingest(
    conversationId: string,
    buffer: Buffer,
    fileName: string,
    options?: { max_chunk_tokens?: number },
  ): Promise<IngestionResult> {
    const content = buffer.toString('utf-8');
    const language = this.detectLanguage(fileName);
    const maxTokens = options?.max_chunk_tokens ?? 512;

    // Split code into semantic chunks (functions, classes, or line-based)
    const chunks = this.chunkCode(content, language, maxTokens);

    this.logger.log(
      `Ingesting code ${fileName} (${language}): ${chunks.length} chunks`,
    );

    let embeddingsStored = 0;

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const tokenCount = this.tokenCounter.countTokens(chunk.content);

      const message = await this.conversationService.addMessage(conversationId, {
        role: 'system' as any,
        content: chunk.content,
        token_count: tokenCount,
        metadata: {
          source: 'code-ingestion',
          source_type: DataSourceType.CODE,
          file_name: fileName,
          language,
          chunk_index: i,
          chunk_type: chunk.type,
          identifiers: chunk.identifiers,
        },
      });

      try {
        await this.embeddingService.store(conversationId, {
          id: message.id,
          conversation_id: conversationId,
          role: message.role,
          content: chunk.content,
          token_count: tokenCount,
          created_at: message.created_at,
        });
        embeddingsStored++;
      } catch (err) {
        this.logger.warn(`Embedding failed for code chunk ${i}: ${err.message}`);
      }
    }

    return {
      source_type: DataSourceType.CODE,
      file_name: fileName,
      chunks_created: chunks.length,
      embeddings_stored: embeddingsStored,
      metadata: {
        language,
        line_count: content.split('\n').length,
        char_count: content.length,
      },
    };
  }

  detectLanguage(fileName: string): string {
    const ext = fileName.split('.').pop()?.toLowerCase() || '';
    for (const [lang, config] of Object.entries(LANGUAGE_CONFIG)) {
      if (config.extensions.includes(ext)) return lang;
    }
    return 'unknown';
  }

  /**
   * Split code into semantic chunks: functions, classes, or fixed-size blocks.
   */
  private chunkCode(
    content: string,
    language: string,
    maxTokens: number,
  ): Array<{ content: string; type: string; identifiers: string[] }> {
    const config = LANGUAGE_CONFIG[language];

    // If we don't know the language, fall back to line-based chunking
    if (!config) {
      return this.chunkByLines(content, maxTokens);
    }

    // Try to split by functions/classes
    const blocks = this.extractCodeBlocks(content, config);

    if (blocks.length === 0) {
      return this.chunkByLines(content, maxTokens);
    }

    // Merge small blocks, split large ones
    const chunks: Array<{ content: string; type: string; identifiers: string[] }> = [];
    let currentBlock = '';
    let currentIds: string[] = [];
    let currentType = 'mixed';

    for (const block of blocks) {
      const blockTokens = this.tokenCounter.countTokens(block.content);

      if (blockTokens > maxTokens) {
        // Flush current
        if (currentBlock) {
          chunks.push({ content: currentBlock, type: currentType, identifiers: currentIds });
          currentBlock = '';
          currentIds = [];
        }
        // Split large block by lines
        const subChunks = this.chunkByLines(block.content, maxTokens);
        for (const sub of subChunks) {
          chunks.push({ ...sub, identifiers: [...sub.identifiers, ...block.identifiers] });
        }
        continue;
      }

      const combined = currentBlock ? currentBlock + '\n\n' + block.content : block.content;
      const combinedTokens = this.tokenCounter.countTokens(combined);

      if (combinedTokens > maxTokens && currentBlock) {
        chunks.push({ content: currentBlock, type: currentType, identifiers: currentIds });
        currentBlock = block.content;
        currentIds = [...block.identifiers];
        currentType = block.type;
      } else {
        currentBlock = combined;
        currentIds.push(...block.identifiers);
        currentType = block.type;
      }
    }

    if (currentBlock) {
      chunks.push({ content: currentBlock, type: currentType, identifiers: currentIds });
    }

    return chunks;
  }

  private extractCodeBlocks(
    content: string,
    config: typeof LANGUAGE_CONFIG[string],
  ): Array<{ content: string; type: string; identifiers: string[] }> {
    const lines = content.split('\n');
    const blocks: Array<{ content: string; type: string; identifiers: string[] }> = [];
    let currentBlock: string[] = [];
    let braceDepth = 0;
    let inBlock = false;
    let blockType = 'code';
    let blockIds: string[] = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      // Detect function/class start
      const funcMatches = line.match(config.function_pattern);
      const classMatches = line.match(config.class_pattern);

      if ((funcMatches || classMatches) && !inBlock) {
        // Flush previous accumulated lines
        if (currentBlock.length > 0) {
          blocks.push({
            content: currentBlock.join('\n'),
            type: blockType,
            identifiers: blockIds,
          });
          currentBlock = [];
          blockIds = [];
        }

        blockType = classMatches ? 'class' : 'function';
        if (funcMatches) blockIds.push(...funcMatches.map((m) => m.trim()));
        if (classMatches) blockIds.push(...classMatches.map((m) => m.trim()));
        inBlock = true;
      }

      currentBlock.push(line);

      // Track brace depth for block boundaries
      braceDepth += (line.match(/\{/g) || []).length;
      braceDepth -= (line.match(/\}/g) || []).length;

      if (inBlock && braceDepth <= 0 && currentBlock.length > 1) {
        blocks.push({
          content: currentBlock.join('\n'),
          type: blockType,
          identifiers: blockIds,
        });
        currentBlock = [];
        blockIds = [];
        inBlock = false;
        braceDepth = 0;
      }
    }

    // Flush remaining
    if (currentBlock.length > 0) {
      blocks.push({
        content: currentBlock.join('\n'),
        type: blockType,
        identifiers: blockIds,
      });
    }

    return blocks;
  }

  private chunkByLines(
    content: string,
    maxTokens: number,
  ): Array<{ content: string; type: string; identifiers: string[] }> {
    const lines = content.split('\n');
    const chunks: Array<{ content: string; type: string; identifiers: string[] }> = [];
    let current: string[] = [];
    let currentTokens = 0;

    for (const line of lines) {
      const lineTokens = this.tokenCounter.countTokens(line);
      if (currentTokens + lineTokens > maxTokens && current.length > 0) {
        chunks.push({ content: current.join('\n'), type: 'code', identifiers: [] });
        current = [];
        currentTokens = 0;
      }
      current.push(line);
      currentTokens += lineTokens;
    }

    if (current.length > 0) {
      chunks.push({ content: current.join('\n'), type: 'code', identifiers: [] });
    }

    return chunks;
  }
}
