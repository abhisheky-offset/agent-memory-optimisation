import { Injectable, Logger } from '@nestjs/common';
import {
  ContentBlock,
  ContentBlockType,
  ParsedDocument,
} from './interfaces/document.interface';

/**
 * Detects and classifies content structure in parsed documents.
 * Works with both plain text and markdown-formatted content.
 */
@Injectable()
export class StructureAnalyzerService {
  private readonly logger = new Logger(StructureAnalyzerService.name);

  /**
   * Analyze a parsed document and populate its content_blocks.
   */
  analyze(doc: ParsedDocument): ParsedDocument {
    const lines = doc.raw_text.split('\n');
    const blocks: ContentBlock[] = [];
    let position = 0;

    let i = 0;
    while (i < lines.length) {
      const line = lines[i];

      // Skip empty lines
      if (line.trim() === '') {
        i++;
        position++;
        continue;
      }

      // Check for code blocks (fenced)
      if (line.trim().startsWith('```')) {
        const { block, endIndex } = this.extractCodeBlock(lines, i, position);
        blocks.push(block);
        position += endIndex - i + 1;
        i = endIndex + 1;
        continue;
      }

      // Check for tables (pipe-based markdown tables)
      if (this.isTableRow(line) && i + 1 < lines.length && this.isTableSeparator(lines[i + 1])) {
        const { block, endIndex } = this.extractTable(lines, i, position);
        blocks.push(block);
        position += endIndex - i + 1;
        i = endIndex + 1;
        continue;
      }

      // Check for headings
      const headingMatch = line.match(/^(#{1,6})\s+(.+)/);
      if (headingMatch) {
        blocks.push({
          type: ContentBlockType.HEADING,
          content: headingMatch[2].trim(),
          metadata: {
            heading_level: headingMatch[1].length,
            position,
          },
        });
        i++;
        position++;
        continue;
      }

      // Check for underline-style headings
      if (i + 1 < lines.length && /^[=]+\s*$/.test(lines[i + 1])) {
        blocks.push({
          type: ContentBlockType.HEADING,
          content: line.trim(),
          metadata: { heading_level: 1, position },
        });
        i += 2;
        position += 2;
        continue;
      }
      if (i + 1 < lines.length && /^[-]+\s*$/.test(lines[i + 1]) && line.trim().length > 0) {
        blocks.push({
          type: ContentBlockType.HEADING,
          content: line.trim(),
          metadata: { heading_level: 2, position },
        });
        i += 2;
        position += 2;
        continue;
      }

      // Check for blockquotes
      if (line.trim().startsWith('>')) {
        const { block, endIndex } = this.extractBlockquote(lines, i, position);
        blocks.push(block);
        position += endIndex - i + 1;
        i = endIndex + 1;
        continue;
      }

      // Check for lists (ordered or unordered)
      if (this.isListItem(line)) {
        const { block, endIndex } = this.extractList(lines, i, position);
        blocks.push(block);
        position += endIndex - i + 1;
        i = endIndex + 1;
        continue;
      }

      // Default: paragraph (collect consecutive non-empty, non-special lines)
      const { block, endIndex } = this.extractParagraph(lines, i, position);
      blocks.push(block);
      position += endIndex - i + 1;
      i = endIndex + 1;
    }

    doc.content_blocks = blocks;

    this.logger.debug(
      `Analyzed ${doc.metadata.file_name}: ${blocks.length} blocks detected`,
    );

    return doc;
  }

  // ─── Extractors ──────────────────────────────────────────

  private extractCodeBlock(
    lines: string[],
    startIdx: number,
    position: number,
  ): { block: ContentBlock; endIndex: number } {
    const langMatch = lines[startIdx].trim().match(/^```(\w*)/);
    const language = langMatch?.[1] || undefined;

    let endIdx = startIdx + 1;
    while (endIdx < lines.length && !lines[endIdx].trim().startsWith('```')) {
      endIdx++;
    }

    const content = lines.slice(startIdx + 1, endIdx).join('\n');

    return {
      block: {
        type: ContentBlockType.CODE,
        content,
        metadata: { language, position },
      },
      endIndex: Math.min(endIdx, lines.length - 1),
    };
  }

  private extractTable(
    lines: string[],
    startIdx: number,
    position: number,
  ): { block: ContentBlock; endIndex: number } {
    let endIdx = startIdx;
    while (endIdx < lines.length && this.isTableRow(lines[endIdx])) {
      endIdx++;
    }

    const tableLines = lines.slice(startIdx, endIdx);
    const content = tableLines.join('\n');

    // Count rows and columns (exclude separator row)
    const dataRows = tableLines.filter((l) => !this.isTableSeparator(l));
    const colCount = (tableLines[0].match(/\|/g)?.length ?? 1) - 1;

    return {
      block: {
        type: ContentBlockType.TABLE,
        content,
        metadata: {
          row_count: dataRows.length,
          col_count: Math.max(colCount, 1),
          position,
        },
      },
      endIndex: endIdx - 1,
    };
  }

  private extractBlockquote(
    lines: string[],
    startIdx: number,
    position: number,
  ): { block: ContentBlock; endIndex: number } {
    let endIdx = startIdx;
    while (endIdx < lines.length && lines[endIdx].trim().startsWith('>')) {
      endIdx++;
    }

    const content = lines
      .slice(startIdx, endIdx)
      .map((l) => l.replace(/^>\s?/, ''))
      .join('\n');

    return {
      block: {
        type: ContentBlockType.BLOCKQUOTE,
        content,
        metadata: { position },
      },
      endIndex: endIdx - 1,
    };
  }

  private extractList(
    lines: string[],
    startIdx: number,
    position: number,
  ): { block: ContentBlock; endIndex: number } {
    const isOrdered = /^\d+[.)]\s/.test(lines[startIdx].trim());
    let endIdx = startIdx;

    while (endIdx < lines.length) {
      const trimmed = lines[endIdx].trim();
      if (trimmed === '') break;
      // Continue if it's a list item or indented continuation
      if (this.isListItem(lines[endIdx]) || /^\s{2,}/.test(lines[endIdx])) {
        endIdx++;
      } else {
        break;
      }
    }

    const content = lines.slice(startIdx, endIdx).join('\n');

    return {
      block: {
        type: ContentBlockType.LIST,
        content,
        metadata: {
          list_type: isOrdered ? 'ordered' : 'unordered',
          position,
        },
      },
      endIndex: endIdx - 1,
    };
  }

  private extractParagraph(
    lines: string[],
    startIdx: number,
    position: number,
  ): { block: ContentBlock; endIndex: number } {
    let endIdx = startIdx;

    while (endIdx < lines.length) {
      const line = lines[endIdx];
      if (line.trim() === '') break;
      if (line.trim().startsWith('#')) break;
      if (line.trim().startsWith('```')) break;
      if (line.trim().startsWith('>')) break;
      if (this.isListItem(line) && endIdx !== startIdx) break;
      if (this.isTableRow(line) && endIdx + 1 < lines.length && this.isTableSeparator(lines[endIdx + 1])) break;
      endIdx++;
    }

    const content = lines.slice(startIdx, endIdx).join('\n');

    return {
      block: {
        type: ContentBlockType.PARAGRAPH,
        content,
        metadata: { position },
      },
      endIndex: endIdx - 1,
    };
  }

  // ─── Detection Helpers ───────────────────────────────────

  private isTableRow(line: string): boolean {
    const trimmed = line.trim();
    return trimmed.startsWith('|') && trimmed.endsWith('|');
  }

  private isTableSeparator(line: string): boolean {
    return /^\|[\s:|-]+\|$/.test(line.trim());
  }

  private isListItem(line: string): boolean {
    const trimmed = line.trim();
    return /^[-*+]\s/.test(trimmed) || /^\d+[.)]\s/.test(trimmed);
  }
}
