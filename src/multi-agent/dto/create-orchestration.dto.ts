import {
  IsString,
  IsOptional,
  IsEnum,
  IsArray,
  ValidateNested,
  IsNumber,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ExecutionStrategy } from '../interfaces/multi-agent.interface';

class AgentRoleDto {
  @IsString()
  agent_id: string;

  @IsString()
  role: string;

  @IsOptional()
  @IsString()
  model?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  capabilities?: string[];

  @IsOptional()
  @IsString()
  description?: string;
}

class SubTaskDto {
  @IsString()
  agent_id: string;

  @IsString()
  goal: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  dependencies?: string[];
}

export class CreateOrchestrationDto {
  @IsString()
  goal: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AgentRoleDto)
  agents: AgentRoleDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SubTaskDto)
  tasks: SubTaskDto[];

  @IsOptional()
  @IsEnum(ExecutionStrategy)
  strategy?: ExecutionStrategy;
}

export class UpdateSubTaskDto {
  @IsString()
  status: 'pending' | 'running' | 'completed' | 'failed';

  @IsOptional()
  result?: any;

  @IsOptional()
  @IsString()
  error?: string;
}
