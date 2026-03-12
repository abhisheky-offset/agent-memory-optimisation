import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AgentSession } from '../database/entities/agent-session.entity';
import { ToolCallLog } from '../database/entities/tool-call-log.entity';
import { AgentSessionController } from './agent-session.controller';
import { AgentSessionService } from './agent-session.service';

@Module({
  imports: [TypeOrmModule.forFeature([AgentSession, ToolCallLog])],
  controllers: [AgentSessionController],
  providers: [AgentSessionService],
  exports: [AgentSessionService],
})
export class AgentSessionModule {}
