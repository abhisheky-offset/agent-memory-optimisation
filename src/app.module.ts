import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DatabaseModule } from './database/database.module';
import { ObservabilityModule } from './observability/observability.module';
import { ConversationModule } from './conversation/conversation.module';
import { RedisModule } from './redis/redis.module';
import { TokenCounterModule } from './token-counter/token-counter.module';
import { STMModule } from './stm/stm.module';
import { EmbeddingModule } from './embedding/embedding.module';
import { SummarizationModule } from './summarization/summarization.module';
import { MemoryModule } from './memory/memory.module';
import { AgentSessionModule } from './agent-session/agent-session.module';
import { HealthModule } from './health/health.module';
import { ChatModule } from './chat/chat.module';
import { PlannerModule } from './planner/planner.module';
import { DataProcessingModule } from './data-processing/data-processing.module';
import { DataSourceModule } from './data-source/data-source.module';
import { EvaluationModule } from './evaluation/evaluation.module';
import { HumanValidationModule } from './human-validation/human-validation.module';
import { MultiAgentModule } from './multi-agent/multi-agent.module';
import {
  appConfig,
  databaseConfig,
  redisConfig,
  openaiConfig,
  ollamaConfig,
  memoryConfig,
  routerConfig,
} from './config';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [
        appConfig,
        databaseConfig,
        redisConfig,
        openaiConfig,
        ollamaConfig,
        memoryConfig,
        routerConfig,
      ],
    }),
    DatabaseModule,
    ObservabilityModule,
    ConversationModule,
    RedisModule,
    TokenCounterModule,
    STMModule,
    EmbeddingModule,
    SummarizationModule,
    MemoryModule,
    AgentSessionModule,
    HealthModule,
    ChatModule,
    PlannerModule,
    DataProcessingModule,
    DataSourceModule,
    EvaluationModule,
    HumanValidationModule,
    MultiAgentModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
