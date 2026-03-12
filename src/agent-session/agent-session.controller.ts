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

@ApiTags('Agent Sessions')
@Controller('sessions')
export class AgentSessionController {
  constructor(private readonly sessionService: AgentSessionService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new agent session' })
  create(@Body() dto: CreateSessionDto) {
    return this.sessionService.create(dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get session by ID with tool calls' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.sessionService.findOne(id);
  }

  @Get()
  @ApiOperation({ summary: 'List sessions for an agent' })
  @ApiQuery({ name: 'agent_id', required: true })
  findByAgent(@Query('agent_id') agentId: string) {
    return this.sessionService.findByAgent(agentId);
  }

  // ─── State Transitions ───────────────────────────────────

  @Post(':id/start')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Start a session (PENDING/PAUSED → RUNNING)' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  start(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('worker_id') workerId: string,
  ) {
    return this.sessionService.start(id, workerId);
  }

  @Post(':id/pause')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Pause a session (RUNNING → PAUSED)' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  pause(@Param('id', ParseUUIDPipe) id: string) {
    return this.sessionService.pause(id);
  }

  @Post(':id/complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Complete a session (RUNNING → COMPLETED)' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  complete(@Param('id', ParseUUIDPipe) id: string) {
    return this.sessionService.complete(id);
  }

  @Post(':id/fail')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Fail a session (RUNNING → FAILED)' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  fail(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('error') error: string,
  ) {
    return this.sessionService.fail(id, error);
  }

  @Post(':id/recover')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Recover a session (FAILED → RECOVERING)' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  recover(@Param('id', ParseUUIDPipe) id: string) {
    return this.sessionService.recover(id);
  }

  // ─── Step & State ─────────────────────────────────────────

  @Post(':id/advance')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Advance to next step' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  advanceStep(@Param('id', ParseUUIDPipe) id: string) {
    return this.sessionService.advanceStep(id);
  }

  @Patch(':id/state')
  @ApiOperation({ summary: 'Patch session state' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  updateState(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() patch: Record<string, any>,
  ) {
    return this.sessionService.updateState(id, patch);
  }

  // ─── Tool Calls ───────────────────────────────────────────

  @Post(':id/tool-calls')
  @ApiOperation({ summary: 'Log a tool call (idempotent)' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  logToolCall(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LogToolCallDto,
  ) {
    return this.sessionService.logToolCall(id, dto);
  }

  @Patch('tool-calls/:toolCallId/complete')
  @ApiOperation({ summary: 'Complete a tool call with output' })
  @ApiParam({ name: 'toolCallId', type: 'string', format: 'uuid' })
  completeToolCall(
    @Param('toolCallId', ParseUUIDPipe) toolCallId: string,
    @Body() dto: CompleteToolCallDto,
  ) {
    return this.sessionService.completeToolCall(toolCallId, dto);
  }

  @Get(':id/tool-calls')
  @ApiOperation({ summary: 'List tool calls for a session' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  getToolCalls(@Param('id', ParseUUIDPipe) id: string) {
    return this.sessionService.getToolCalls(id);
  }
}
