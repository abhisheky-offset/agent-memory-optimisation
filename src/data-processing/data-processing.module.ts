import { Module } from '@nestjs/common';
import { TokenCounterModule } from '../token-counter/token-counter.module';
import { DataProcessingController } from './data-processing.controller';
import { DocumentParserService } from './document-parser.service';
import { StructureAnalyzerService } from './structure-analyzer.service';
import { ChunkingService } from './chunking.service';
import { KeywordExtractorService } from './keyword-extractor.service';
import { QuestionGeneratorService } from './question-generator.service';

@Module({
  imports: [TokenCounterModule],
  controllers: [DataProcessingController],
  providers: [
    DocumentParserService,
    StructureAnalyzerService,
    ChunkingService,
    KeywordExtractorService,
    QuestionGeneratorService,
  ],
  exports: [
    DocumentParserService,
    StructureAnalyzerService,
    ChunkingService,
    KeywordExtractorService,
    QuestionGeneratorService,
  ],
})
export class DataProcessingModule {}
