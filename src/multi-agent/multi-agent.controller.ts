import {
  Controller,
  Get,
  Post,
  Put,
  Param,
  Body,
  Query,
} from '@nestjs/common';
import { ResponseUtil } from '../common/interfaces';
import { OrchestratorService } from './orchestrator.service';
import { AgentCommunicationService } from './agent-communication.service';
import { DelegationService } from './delegation.service';
import { CreateOrchestrationDto, UpdateSubTaskDto } from './dto/create-orchestration.dto';
import { SendMessageDto, BroadcastDto, SharedContextDto } from './dto/send-message.dto';
import { DelegateTaskDto, ReportResultDto } from './dto/delegate-task.dto';

@Controller()
export class MultiAgentController {
  constructor(
    private readonly orchestrator: OrchestratorService,
    private readonly communication: AgentCommunicationService,
    private readonly delegation: DelegationService,
  ) {}

  // ─── Orchestration ────────────────────────────────────────

  @Post('sessions/:sessionId/orchestrate')
  async createOrchestration(
    @Param('sessionId') sessionId: string,
    @Body() dto: CreateOrchestrationDto,
  ) {
    const plan = await this.orchestrator.createPlan(
      sessionId,
      dto.goal,
      dto.agents,
      dto.tasks,
      dto.strategy,
    );
    return ResponseUtil.success(plan, 'Orchestration plan created');
  }

  @Post('orchestrations/:planId/execute')
  async executeOrchestration(@Param('planId') planId: string) {
    const plan = await this.orchestrator.execute(planId);
    return ResponseUtil.success(plan, 'Orchestration execution completed');
  }

  @Get('orchestrations/:planId')
  async getOrchestration(@Param('planId') planId: string) {
    const plan = await this.orchestrator.getPlan(planId);
    return ResponseUtil.success(plan, 'Orchestration plan retrieved');
  }

  @Get('orchestrations/:planId/agents')
  async getOrchestrationAgents(@Param('planId') planId: string) {
    const agents = await this.orchestrator.getAgents(planId);
    return ResponseUtil.success(agents, 'Registered agents retrieved');
  }

  @Put('orchestrations/:planId/tasks/:taskId')
  async updateSubTask(
    @Param('planId') planId: string,
    @Param('taskId') taskId: string,
    @Body() dto: UpdateSubTaskDto,
  ) {
    const plan = await this.orchestrator.updateSubTask(planId, taskId, dto);
    return ResponseUtil.success(plan, 'Sub-task updated');
  }

  // ─── Inter-Agent Communication ────────────────────────────

  @Post('agents/messages')
  async sendMessage(@Body() dto: SendMessageDto) {
    const message = await this.communication.sendMessage(
      dto.from_agent,
      dto.to_agent,
      dto.type,
      dto.payload,
      { channel: dto.channel, correlation_id: dto.correlation_id },
    );
    return ResponseUtil.success(message, 'Message sent');
  }

  @Post('agents/broadcast')
  async broadcast(@Body() dto: BroadcastDto) {
    const message = await this.communication.broadcast(
      dto.from_agent,
      dto.channel,
      dto.payload,
      { correlation_id: dto.correlation_id },
    );
    return ResponseUtil.success(message, 'Broadcast sent');
  }

  @Get('agents/:agentId/inbox')
  async getInbox(
    @Param('agentId') agentId: string,
    @Query('since') since?: string,
    @Query('limit') limit?: string,
  ) {
    const messages = await this.communication.getInbox(agentId, {
      since: since ? new Date(since) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
    return ResponseUtil.success(messages, 'Inbox messages retrieved');
  }

  @Get('agents/channels/:channel')
  async getChannelMessages(
    @Param('channel') channel: string,
    @Query('since') since?: string,
    @Query('limit') limit?: string,
  ) {
    const messages = await this.communication.getChannelMessages(channel, {
      since: since ? new Date(since) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
    return ResponseUtil.success(messages, 'Channel messages retrieved');
  }

  @Post('agents/:agentId/inbox/clear')
  async clearInbox(@Param('agentId') agentId: string) {
    const count = await this.communication.clearInbox(agentId);
    return ResponseUtil.success({ cleared: count }, 'Inbox cleared');
  }

  // ─── Shared Context ───────────────────────────────────────

  @Post('agents/shared-context/:contextId')
  async setSharedContext(
    @Param('contextId') contextId: string,
    @Body() dto: SharedContextDto,
  ) {
    await this.communication.setSharedContext(contextId, dto.key, dto.value);
    return ResponseUtil.success(null, 'Shared context updated');
  }

  @Get('agents/shared-context/:contextId')
  async getSharedContext(
    @Param('contextId') contextId: string,
    @Query('key') key?: string,
  ) {
    if (key) {
      const value = await this.communication.getSharedContext(contextId, key);
      return ResponseUtil.success({ [key]: value }, 'Shared context retrieved');
    }
    const all = await this.communication.getAllSharedContext(contextId);
    return ResponseUtil.success(all, 'All shared context retrieved');
  }

  // ─── Delegation ───────────────────────────────────────────

  @Post('sessions/:sessionId/delegate')
  async delegateTask(
    @Param('sessionId') sessionId: string,
    @Body() dto: DelegateTaskDto,
  ) {
    const result = await this.delegation.delegate({
      from_session_id: sessionId,
      from_agent_id: dto.from_agent_id,
      to_agent_id: dto.to_agent_id,
      task: dto.task,
      context: dto.context ?? {},
      priority: dto.priority,
      timeout_ms: dto.timeout_ms,
    });
    return ResponseUtil.success(result, 'Task delegated');
  }

  @Post('delegations/:delegationId/result')
  async reportDelegationResult(
    @Param('delegationId') delegationId: string,
    @Body() dto: ReportResultDto,
  ) {
    const result = await this.delegation.reportResult(
      delegationId,
      dto.result,
      dto.success,
      dto.error,
    );
    return ResponseUtil.success(result, 'Delegation result reported');
  }

  @Get('delegations/:delegationId')
  async getDelegation(@Param('delegationId') delegationId: string) {
    const delegation = await this.delegation.getDelegation(delegationId);
    return ResponseUtil.success(delegation, 'Delegation retrieved');
  }

  @Get('sessions/:sessionId/delegations')
  async getSessionDelegations(@Param('sessionId') sessionId: string) {
    const delegations = await this.delegation.getDelegationsBySession(sessionId);
    return ResponseUtil.success(delegations, 'Session delegations retrieved');
  }

  @Get('agents/:agentId/delegations/pending')
  async getPendingDelegations(@Param('agentId') agentId: string) {
    const pending = await this.delegation.getPendingDelegations(agentId);
    return ResponseUtil.success(pending, 'Pending delegations retrieved');
  }
}
