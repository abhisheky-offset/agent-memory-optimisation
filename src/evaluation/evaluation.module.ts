import { Module } from '@nestjs/common';
import { RedisModule } from '../redis/redis.module';
import { TokenCounterModule } from '../token-counter/token-counter.module';
import { EvaluationController } from './evaluation.controller';
import { CostTrackingService } from './cost-tracking.service';
import { LlmJudgeService } from './llm-judge.service';
import { RetrievalMetricsService } from './retrieval-metrics.service';

@Module({
  imports: [RedisModule, TokenCounterModule],
  controllers: [EvaluationController],
  providers: [CostTrackingService, LlmJudgeService, RetrievalMetricsService],
  exports: [CostTrackingService, LlmJudgeService, RetrievalMetricsService],
})
export class EvaluationModule {}
