import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import {
  Conversation,
  Message,
  Embedding,
  Summary,
  AgentSession,
  ToolCallLog,
  ApprovalRequest,
  AuditReview,
  StrategicDirective,
} from './entities';

const entities = [
  Conversation,
  Message,
  Embedding,
  Summary,
  AgentSession,
  ToolCallLog,
  ApprovalRequest,
  AuditReview,
  StrategicDirective,
];

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        host: configService.get<string>('database.host'),
        port: configService.get<number>('database.port'),
        username: configService.get<string>('database.user'),
        password: configService.get<string>('database.password'),
        database: configService.get<string>('database.name'),
        entities,
      }),
      inject: [ConfigService],
    }),
    TypeOrmModule.forFeature(entities),
  ],
  exports: [TypeOrmModule],
})
export class DatabaseModule {}
