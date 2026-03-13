import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiParam } from '@nestjs/swagger';
import { PlannerService } from './planner.service';
import { AgentSessionService } from '../agent-session/agent-session.service';
import { GeneratePlanDto, CompleteStepDto } from './dto';
import { ResponseUtil } from '../common/interfaces/api-response.interface';
import { ExecutionPlan } from './plan.interfaces';

@ApiTags('Planner')
@Controller('sessions/:sessionId/plan')
export class PlannerController {
  constructor(
    private readonly plannerService: PlannerService,
    private readonly sessionService: AgentSessionService,
  ) {}

  @Post('generate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Generate an execution plan for a session' })
  @ApiParam({ name: 'sessionId', type: 'string', format: 'uuid' })
  async generatePlan(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() dto: GeneratePlanDto,
  ) {
    const plan = await this.plannerService.generatePlan(sessionId, {
      goal: dto.goal,
      context: dto.context,
      available_tools: dto.available_tools,
      max_steps: dto.max_steps,
    });
    return ResponseUtil.success(plan, 'Plan generated successfully');
  }

  @Get()
  @ApiOperation({ summary: 'Get the current plan for a session' })
  @ApiParam({ name: 'sessionId', type: 'string', format: 'uuid' })
  async getPlan(@Param('sessionId', ParseUUIDPipe) sessionId: string) {
    const session = await this.sessionService.findOne(sessionId);
    const plan = session.state?.plan as ExecutionPlan | undefined;
    if (!plan) {
      throw new NotFoundException('No plan found for this session');
    }
    return ResponseUtil.success(plan, 'Plan retrieved successfully');
  }

  @Get('next-step')
  @ApiOperation({ summary: 'Get the next executable step in the plan' })
  @ApiParam({ name: 'sessionId', type: 'string', format: 'uuid' })
  async getNextStep(@Param('sessionId', ParseUUIDPipe) sessionId: string) {
    const session = await this.sessionService.findOne(sessionId);
    const plan = session.state?.plan as ExecutionPlan | undefined;
    if (!plan) {
      throw new NotFoundException('No plan found for this session');
    }

    const nextStep = this.plannerService.getNextStep(plan);
    if (!nextStep) {
      const complete = this.plannerService.isPlanComplete(plan);
      const blocked = this.plannerService.isPlanBlocked(plan);
      return ResponseUtil.success(
        { step: null, plan_complete: complete, plan_blocked: blocked },
        complete ? 'Plan is fully completed' : blocked ? 'Plan is blocked by failed steps' : 'No step ready to execute',
      );
    }

    return ResponseUtil.success(
      { step: nextStep, plan_complete: false, plan_blocked: false },
      `Next step: ${nextStep.description}`,
    );
  }

  @Post('steps/:stepIndex/start')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark a step as running' })
  @ApiParam({ name: 'sessionId', type: 'string', format: 'uuid' })
  @ApiParam({ name: 'stepIndex', type: 'number' })
  async startStep(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Param('stepIndex') stepIndex: string,
  ) {
    const session = await this.sessionService.findOne(sessionId);
    const plan = session.state?.plan as ExecutionPlan | undefined;
    if (!plan) {
      throw new NotFoundException('No plan found for this session');
    }

    const idx = parseInt(stepIndex, 10);
    const updatedPlan = await this.plannerService.markStepRunning(
      sessionId,
      plan,
      idx,
    );
    return ResponseUtil.success(updatedPlan.steps[idx], 'Step started');
  }

  @Post('steps/complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Complete a step and trigger re-planning if needed' })
  @ApiParam({ name: 'sessionId', type: 'string', format: 'uuid' })
  async completeStep(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() dto: CompleteStepDto,
  ) {
    const session = await this.sessionService.findOne(sessionId);
    const plan = session.state?.plan as ExecutionPlan | undefined;
    if (!plan) {
      throw new NotFoundException('No plan found for this session');
    }

    const { plan: updatedPlan, replanned } =
      await this.plannerService.completeStep(sessionId, plan, {
        step_index: dto.step_index,
        success: dto.success,
        output: dto.output,
        error: dto.error,
      });

    const complete = this.plannerService.isPlanComplete(updatedPlan);

    return ResponseUtil.success(
      {
        plan: updatedPlan,
        replanned,
        plan_complete: complete,
      },
      replanned
        ? 'Step completed, plan was re-evaluated and updated'
        : dto.success
          ? 'Step completed successfully'
          : 'Step failed',
    );
  }

  @Get('status')
  @ApiOperation({ summary: 'Get plan execution status summary' })
  @ApiParam({ name: 'sessionId', type: 'string', format: 'uuid' })
  async getPlanStatus(@Param('sessionId', ParseUUIDPipe) sessionId: string) {
    const session = await this.sessionService.findOne(sessionId);
    const plan = session.state?.plan as ExecutionPlan | undefined;
    if (!plan) {
      throw new NotFoundException('No plan found for this session');
    }

    const statusCounts = plan.steps.reduce(
      (acc, step) => {
        acc[step.status] = (acc[step.status] || 0) + 1;
        return acc;
      },
      {} as Record<string, number>,
    );

    return ResponseUtil.success(
      {
        goal: plan.goal,
        total_steps: plan.steps.length,
        status_counts: statusCounts,
        replanned_count: plan.replanned_count,
        is_complete: this.plannerService.isPlanComplete(plan),
        is_blocked: this.plannerService.isPlanBlocked(plan),
        created_at: plan.created_at,
        updated_at: plan.updated_at,
      },
      'Plan status retrieved successfully',
    );
  }
}
