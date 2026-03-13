import { Module } from '@nestjs/common';
import { AgentSessionModule } from '../agent-session/agent-session.module';
import { PlannerService } from './planner.service';
import { PlannerController } from './planner.controller';

@Module({
  imports: [AgentSessionModule],
  controllers: [PlannerController],
  providers: [PlannerService],
  exports: [PlannerService],
})
export class PlannerModule {}
