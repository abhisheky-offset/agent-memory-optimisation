/**
 * Supported document types for ingestion.
 */
export enum DocumentType {
  PDF = 'pdf',
  DOCX = 'docx',
  TXT = 'txt',
  MARKDOWN = 'markdown',
}

/**
 * Types of content blocks detected by the structure analyzer.
 */
export enum ContentBlockType {
  HEADING = 'heading',
  PARAGRAPH = 'paragraph',
  LIST = 'list',
  TABLE = 'table',
  CODE = 'code',
  BLOCKQUOTE = 'blockquote',
  IMAGE_REF = 'image_ref',
}

/**
 * A structured content block extracted from a document.
 */
export interface ContentBlock {
  type: ContentBlockType;
  content: string;
  metadata: {
    heading_level?: number;
    language?: string;
    row_count?: number;
    col_count?: number;
    list_type?: 'ordered' | 'unordered';
    position: number;
  };
}

/**
 * Result of parsing a document.
 */
export interface ParsedDocument {
  raw_text: string;
  content_blocks: ContentBlock[];
  metadata: {
    title?: string;
    author?: string;
    page_count?: number;
    word_count: number;
    char_count: number;
    document_type: DocumentType;
    file_name: string;
  };
}

/**
 * A chunk produced by the chunking pipeline.
 */
export interface DocumentChunk {
  content: string;
  token_count: number;
  chunk_index: number;
  metadata: {
    source_file: string;
    block_types: ContentBlockType[];
    start_position: number;
    end_position: number;
    has_table: boolean;
    heading_context?: string;
  };
}

/**
 * Metadata extracted from content (keywords, questions).
 */
export interface ExtractedMetadata {
  keywords: string[];
  questions: string[];
  summary?: string;
}
