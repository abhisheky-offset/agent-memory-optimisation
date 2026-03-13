import { IsString, IsOptional, IsEnum, IsObject, IsNumber } from 'class-validator';
import { DirectiveType } from '../../database/entities/strategic-directive.entity';

export class IssueDirectiveDto {
  @IsString()
  issued_by: string;

  @IsEnum(DirectiveType)
  type: DirectiveType;

  @IsString()
  content: string;

  @IsOptional()
  @IsNumber()
  priority?: number;

  @IsOptional()
  @IsString()
  rationale?: string;

  @IsOptional()
  @IsObject()
  metadata?: Record<string, any>;
}

export class SupersedeDirectiveDto {
  @IsString()
  issued_by: string;

  @IsString()
  new_content: string;

  @IsOptional()
  @IsNumber()
  priority?: number;

  @IsOptional()
  @IsString()
  rationale?: string;

  @IsOptional()
  @IsObject()
  metadata?: Record<string, any>;
}
