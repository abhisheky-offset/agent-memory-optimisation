import { IsString, IsOptional, IsEnum, IsObject, IsArray, IsNumber, Min } from 'class-validator';
import { AuditVerdict } from '../../database/entities/audit-review.entity';

export class CreateReviewDto {
  @IsString()
  reviewer: string;

  @IsEnum(AuditVerdict)
  verdict: AuditVerdict;

  @IsString()
  action_summary: string;

  @IsOptional()
  @IsString()
  tool_call_id?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  step_index?: number;

  @IsOptional()
  @IsObject()
  action_output?: Record<string, any>;

  @IsOptional()
  @IsString()
  feedback?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];
}

export class UpdateReviewDto {
  @IsOptional()
  @IsEnum(AuditVerdict)
  verdict?: AuditVerdict;

  @IsOptional()
  @IsString()
  feedback?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];
}
