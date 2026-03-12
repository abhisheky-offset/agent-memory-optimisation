import { Module } from '@nestjs/common';
import { STMModule } from '../stm/stm.module';
import { EmbeddingModule } from '../embedding/embedding.module';
import { SummarizationModule } from '../summarization/summarization.module';
import { TokenCounterModule } from '../token-counter/token-counter.module';
import { MemoryRetrievalService } from './memory-retrieval.service';
import { MemoryController } from './memory.controller';

@Module({
  imports: [STMModule, EmbeddingModule, SummarizationModule, TokenCounterModule],
  controllers: [MemoryController],
  providers: [MemoryRetrievalService],
  exports: [MemoryRetrievalService],
})
export class MemoryModule {}
