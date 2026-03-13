import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { PDFParse } from 'pdf-parse';
import * as mammoth from 'mammoth';
import {
  DocumentType,
  ParsedDocument,
} from './interfaces/document.interface';

@Injectable()
export class DocumentParserService {
  private readonly logger = new Logger(DocumentParserService.name);

  /**
   * Parse a document buffer into structured text based on file type.
   */
  async parse(
    buffer: Buffer,
    fileName: string,
  ): Promise<ParsedDocument> {
    const docType = this.detectDocumentType(fileName);

    let rawText: string;
    let pageCount: number | undefined;

    switch (docType) {
      case DocumentType.PDF:
        ({ rawText, pageCount } = await this.parsePdf(buffer));
        break;
      case DocumentType.DOCX:
        rawText = await this.parseDocx(buffer);
        break;
      case DocumentType.TXT:
      case DocumentType.MARKDOWN:
        rawText = buffer.toString('utf-8');
        break;
      default:
        throw new BadRequestException(`Unsupported document type: ${fileName}`);
    }

    const wordCount = rawText.split(/\s+/).filter(Boolean).length;

    return {
      raw_text: rawText,
      content_blocks: [], // Populated by StructureAnalyzer
      metadata: {
        page_count: pageCount,
        word_count: wordCount,
        char_count: rawText.length,
        document_type: docType,
        file_name: fileName,
      },
    };
  }

  /**
   * Detect document type from file extension.
   */
  detectDocumentType(fileName: string): DocumentType {
    const ext = fileName.split('.').pop()?.toLowerCase();
    switch (ext) {
      case 'pdf':
        return DocumentType.PDF;
      case 'docx':
        return DocumentType.DOCX;
      case 'txt':
        return DocumentType.TXT;
      case 'md':
      case 'markdown':
        return DocumentType.MARKDOWN;
      default:
        throw new BadRequestException(
          `Unsupported file extension: .${ext}. Supported: pdf, docx, txt, md`,
        );
    }
  }

  private async parsePdf(
    buffer: Buffer,
  ): Promise<{ rawText: string; pageCount: number }> {
    try {
      const parser = new PDFParse({ data: buffer });
      const [textResult, infoResult] = await Promise.all([
        parser.getText(),
        parser.getInfo(),
      ]);
      return {
        rawText: textResult.text,
        pageCount: infoResult.total,
      };
    } catch (error) {
      this.logger.error(`PDF parsing failed: ${error.message}`);
      throw new BadRequestException('Failed to parse PDF file');
    }
  }

  private async parseDocx(buffer: Buffer): Promise<string> {
    try {
      const result = await mammoth.extractRawText({ buffer });
      if (result.messages.length > 0) {
        this.logger.warn(
          `DOCX warnings: ${result.messages.map((m) => m.message).join(', ')}`,
        );
      }
      return result.value;
    } catch (error) {
      this.logger.error(`DOCX parsing failed: ${error.message}`);
      throw new BadRequestException('Failed to parse DOCX file');
    }
  }
}
