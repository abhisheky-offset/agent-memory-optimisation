import { IsString, IsOptional, IsEnum, IsObject, IsNumber, Min } from 'class-validator';
import { RiskLevel } from '../../database/entities/approval-request.entity';

export class RequestApprovalDto {
  @IsString()
  action_type: string;

  @IsString()
  description: string;

  @IsOptional()
  @IsObject()
  action_payload?: Record<string, any>;

  @IsOptional()
  @IsEnum(RiskLevel)
  risk_level?: RiskLevel;

  @IsOptional()
  @IsNumber()
  @Min(0)
  step_index?: number;

  @IsOptional()
  @IsNumber()
  @Min(1000)
  expires_in_ms?: number;
}

export class ReviewApprovalDto {
  @IsString()
  reviewed_by: string;

  @IsOptional()
  @IsString()
  comment?: string;
}
