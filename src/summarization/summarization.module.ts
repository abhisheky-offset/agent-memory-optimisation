import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Summary } from '../database/entities/summary.entity';
import { Message } from '../database/entities/message.entity';
import { TokenCounterModule } from '../token-counter/token-counter.module';
import { SummarizationService } from './summarization.service';

@Module({
  imports: [TypeOrmModule.forFeature([Summary, Message]), TokenCounterModule],
  providers: [SummarizationService],
  exports: [SummarizationService],
})
export class SummarizationModule {}
