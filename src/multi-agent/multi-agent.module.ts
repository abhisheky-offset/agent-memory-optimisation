import { Module } from '@nestjs/common';
import { AgentSessionModule } from '../agent-session/agent-session.module';
import { MultiAgentController } from './multi-agent.controller';
import { OrchestratorService } from './orchestrator.service';
import { AgentCommunicationService } from './agent-communication.service';
import { DelegationService } from './delegation.service';

@Module({
  imports: [AgentSessionModule],
  controllers: [MultiAgentController],
  providers: [OrchestratorService, AgentCommunicationService, DelegationService],
  exports: [OrchestratorService, AgentCommunicationService, DelegationService],
})
export class MultiAgentModule {}
