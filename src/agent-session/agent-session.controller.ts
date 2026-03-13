import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiParam, ApiQuery } from '@nestjs/swagger';
import { SessionStatus } from '../database/entities/agent-session.entity';
import { AgentSessionService } from './agent-session.service';
import { CreateSessionDto, LogToolCallDto, CompleteToolCallDto } from './dto';
import { ResponseUtil } from '../common/interfaces/api-response.interface';

@ApiTags('Agent Sessions')
@Controller('sessions')
export class AgentSessionController {
  constructor(private readonly sessionService: AgentSessionService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new agent session' })
  async create(@Body() dto: CreateSessionDto) {
    const session = await this.sessionService.create(dto);
    return ResponseUtil.success(session, 'Session created successfully');
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get session by ID with tool calls' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    const session = await this.sessionService.findOne(id);
    return ResponseUtil.success(session, 'Session retrieved successfully');
  }

  @Get()
  @ApiOperation({ summary: 'List sessions for an agent' })
  @ApiQuery({ name: 'agent_id', required: true })
  async findByAgent(@Query('agent_id') agentId: string) {
    const sessions = await this.sessionService.findByAgent(agentId);
    return ResponseUtil.success(sessions, 'Sessions retrieved successfully');
  }

  // ─── State Transitions ───────────────────────────────────

  @Post(':id/start')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Start a session (PENDING/PAUSED → RUNNING)' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  async start(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('worker_id') workerId: string,
  ) {
    const session = await this.sessionService.start(id, workerId);
    return ResponseUtil.success(session, 'Session started successfully');
  }

  @Post(':id/pause')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Pause a session (RUNNING → PAUSED)' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  async pause(@Param('id', ParseUUIDPipe) id: string) {
    const session = await this.sessionService.pause(id);
    return ResponseUtil.success(session, 'Session paused successfully');
  }

  @Post(':id/complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Complete a session (RUNNING → COMPLETED)' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  async complete(@Param('id', ParseUUIDPipe) id: string) {
    const session = await this.sessionService.complete(id);
    return ResponseUtil.success(session, 'Session completed successfully');
  }

  @Post(':id/fail')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Fail a session (RUNNING → FAILED)' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  async fail(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('error') error: string,
  ) {
    const session = await this.sessionService.fail(id, error);
    return ResponseUtil.success(session, 'Session marked as failed');
  }

  @Post(':id/recover')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Recover a session (FAILED → RECOVERING)' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  async recover(@Param('id', ParseUUIDPipe) id: string) {
    const session = await this.sessionService.recover(id);
    return ResponseUtil.success(session, 'Session recovery initiated');
  }

  // ─── Step & State ─────────────────────────────────────────

  @Post(':id/advance')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Advance to next step' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  async advanceStep(@Param('id', ParseUUIDPipe) id: string) {
    const session = await this.sessionService.advanceStep(id);
    return ResponseUtil.success(session, 'Session advanced to next step');
  }

  @Patch(':id/state')
  @ApiOperation({ summary: 'Patch session state' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  async updateState(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() patch: Record<string, any>,
  ) {
    const session = await this.sessionService.updateState(id, patch);
    return ResponseUtil.success(session, 'Session state updated successfully');
  }

  // ─── Tool Calls ───────────────────────────────────────────

  @Post(':id/tool-calls')
  @ApiOperation({ summary: 'Log a tool call (idempotent)' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  async logToolCall(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LogToolCallDto,
  ) {
    const toolCall = await this.sessionService.logToolCall(id, dto);
    return ResponseUtil.success(toolCall, 'Tool call logged successfully');
  }

  @Patch('tool-calls/:toolCallId/complete')
  @ApiOperation({ summary: 'Complete a tool call with output' })
  @ApiParam({ name: 'toolCallId', type: 'string', format: 'uuid' })
  async completeToolCall(
    @Param('toolCallId', ParseUUIDPipe) toolCallId: string,
    @Body() dto: CompleteToolCallDto,
  ) {
    const toolCall = await this.sessionService.completeToolCall(toolCallId, dto);
    return ResponseUtil.success(toolCall, 'Tool call completed successfully');
  }

  @Get(':id/tool-calls')
  @ApiOperation({ summary: 'List tool calls for a session' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  async getToolCalls(@Param('id', ParseUUIDPipe) id: string) {
    const toolCalls = await this.sessionService.getToolCalls(id);
    return ResponseUtil.success(toolCalls, 'Tool calls retrieved successfully');
  }
}
