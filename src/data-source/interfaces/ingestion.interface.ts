export enum DataSourceType {
  DOCUMENT = 'document',
  CODE = 'code',
  SPREADSHEET = 'spreadsheet',
  IMAGE = 'image',
}

export interface IngestionResult {
  source_type: DataSourceType;
  file_name: string;
  chunks_created: number;
  embeddings_stored: number;
  metadata: Record<string, any>;
}
