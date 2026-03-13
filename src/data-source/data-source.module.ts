import { Module } from '@nestjs/common';
import { DataProcessingModule } from '../data-processing/data-processing.module';
import { ConversationModule } from '../conversation/conversation.module';
import { EmbeddingModule } from '../embedding/embedding.module';
import { TokenCounterModule } from '../token-counter/token-counter.module';
import { DataSourceController } from './data-source.controller';
import { DocumentIngestionService } from './document-ingestion.service';
import { CodeIngestionService } from './code-ingestion.service';
import { SpreadsheetIngestionService } from './spreadsheet-ingestion.service';
import { ImageIngestionService } from './image-ingestion.service';

@Module({
  imports: [
    DataProcessingModule,
    ConversationModule,
    EmbeddingModule,
    TokenCounterModule,
  ],
  controllers: [DataSourceController],
  providers: [
    DocumentIngestionService,
    CodeIngestionService,
    SpreadsheetIngestionService,
    ImageIngestionService,
  ],
  exports: [
    DocumentIngestionService,
    CodeIngestionService,
    SpreadsheetIngestionService,
    ImageIngestionService,
  ],
})
export class DataSourceModule {}
