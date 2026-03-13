import { IsString, IsOptional, IsObject, IsNumber, Min } from 'class-validator';

export class DelegateTaskDto {
  @IsString()
  from_agent_id: string;

  @IsString()
  to_agent_id: string;

  @IsString()
  task: string;

  @IsOptional()
  @IsObject()
  context?: Record<string, any>;

  @IsOptional()
  @IsNumber()
  @Min(0)
  priority?: number;

  @IsOptional()
  @IsNumber()
  @Min(1000)
  timeout_ms?: number;
}

export class ReportResultDto {
  result?: any;

  success: boolean;

  @IsOptional()
  @IsString()
  error?: string;
}
