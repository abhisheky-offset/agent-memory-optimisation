import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AgentSessionModule } from '../agent-session/agent-session.module';
import { ApprovalRequest } from '../database/entities/approval-request.entity';
import { AuditReview } from '../database/entities/audit-review.entity';
import { StrategicDirective } from '../database/entities/strategic-directive.entity';
import { HumanValidationController } from './human-validation.controller';
import { GatekeeperService } from './gatekeeper.service';
import { AuditorService } from './auditor.service';
import { StrategistService } from './strategist.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([ApprovalRequest, AuditReview, StrategicDirective]),
    AgentSessionModule,
  ],
  controllers: [HumanValidationController],
  providers: [GatekeeperService, AuditorService, StrategistService],
  exports: [GatekeeperService, AuditorService, StrategistService],
})
export class HumanValidationModule {}
