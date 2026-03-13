import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import * as XLSX from 'xlsx';
import { ConversationService } from '../conversation/conversation.service';
import { EmbeddingService } from '../embedding/embedding.service';
import { TokenCounterService } from '../token-counter/token-counter.service';
import { DataSourceType, IngestionResult } from './interfaces/ingestion.interface';

@Injectable()
export class SpreadsheetIngestionService {
  private readonly logger = new Logger(SpreadsheetIngestionService.name);

  constructor(
    private readonly conversationService: ConversationService,
    private readonly embeddingService: EmbeddingService,
    private readonly tokenCounter: TokenCounterService,
  ) {}

  /**
   * Ingest CSV or XLSX into a conversation's memory.
   * Each sheet is converted to markdown tables and chunked by rows.
   */
  async ingest(
    conversationId: string,
    buffer: Buffer,
    fileName: string,
    options?: { max_rows_per_chunk?: number },
  ): Promise<IngestionResult> {
    const ext = fileName.split('.').pop()?.toLowerCase();
    if (!['csv', 'xlsx', 'xls'].includes(ext || '')) {
      throw new BadRequestException(
        `Unsupported spreadsheet format: .${ext}. Supported: csv, xlsx, xls`,
      );
    }

    const workbook = XLSX.read(buffer, { type: 'buffer' });
    const maxRowsPerChunk = options?.max_rows_per_chunk ?? 25;

    let totalChunks = 0;
    let totalEmbeddings = 0;

    const sheetNames = workbook.SheetNames;

    for (const sheetName of sheetNames) {
      const sheet = workbook.Sheets[sheetName];
      const jsonData = XLSX.utils.sheet_to_json<Record<string, any>>(sheet);

      if (jsonData.length === 0) continue;

      const headers = Object.keys(jsonData[0]);
      const chunks = this.chunkRows(jsonData, headers, maxRowsPerChunk, sheetName);

      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        const tokenCount = this.tokenCounter.countTokens(chunk);

        const message = await this.conversationService.addMessage(conversationId, {
          role: 'system' as any,
          content: chunk,
          token_count: tokenCount,
          metadata: {
            source: 'spreadsheet-ingestion',
            source_type: DataSourceType.SPREADSHEET,
            file_name: fileName,
            sheet_name: sheetName,
            chunk_index: i,
            headers,
            row_count: jsonData.length,
          },
        });

        try {
          await this.embeddingService.store(conversationId, {
            id: message.id,
            conversation_id: conversationId,
            role: message.role,
            content: chunk,
            token_count: tokenCount,
            created_at: message.created_at,
          });
          totalEmbeddings++;
        } catch (err) {
          this.logger.warn(`Embedding failed for sheet ${sheetName} chunk ${i}: ${err.message}`);
        }

        totalChunks++;
      }
    }

    return {
      source_type: DataSourceType.SPREADSHEET,
      file_name: fileName,
      chunks_created: totalChunks,
      embeddings_stored: totalEmbeddings,
      metadata: {
        sheet_count: sheetNames.length,
        sheet_names: sheetNames,
      },
    };
  }

  /**
   * Convert rows into markdown table chunks.
   */
  private chunkRows(
    rows: Record<string, any>[],
    headers: string[],
    maxRows: number,
    sheetName: string,
  ): string[] {
    const chunks: string[] = [];

    for (let i = 0; i < rows.length; i += maxRows) {
      const slice = rows.slice(i, i + maxRows);
      const table = this.toMarkdownTable(slice, headers);
      const context = `Sheet: ${sheetName} | Rows ${i + 1}-${i + slice.length} of ${rows.length}`;
      chunks.push(`${context}\n\n${table}`);
    }

    return chunks;
  }

  private toMarkdownTable(rows: Record<string, any>[], headers: string[]): string {
    const headerRow = `| ${headers.join(' | ')} |`;
    const separator = `| ${headers.map(() => '---').join(' | ')} |`;
    const dataRows = rows.map(
      (row) => `| ${headers.map((h) => String(row[h] ?? '')).join(' | ')} |`,
    );
    return [headerRow, separator, ...dataRows].join('\n');
  }
}
