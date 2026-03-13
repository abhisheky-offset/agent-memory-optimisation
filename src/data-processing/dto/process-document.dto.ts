import {
  IsOptional,
  IsInt,
  IsBoolean,
  Min,
  Max,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';

export class ProcessDocumentQueryDto {
  @ApiPropertyOptional({ description: 'Max tokens per chunk (default 512)', default: 512 })
  @IsOptional()
  @Transform(({ value }) => parseInt(value, 10))
  @IsInt()
  @Min(64)
  @Max(4096)
  max_chunk_tokens?: number;

  @ApiPropertyOptional({ description: 'Overlap tokens between chunks (default 50)', default: 50 })
  @IsOptional()
  @Transform(({ value }) => parseInt(value, 10))
  @IsInt()
  @Min(0)
  @Max(512)
  overlap_tokens?: number;

  @ApiPropertyOptional({ description: 'Extract keywords from chunks (default true)', default: true })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  extract_keywords?: boolean;

  @ApiPropertyOptional({ description: 'Generate HyDE questions from chunks (default true)', default: true })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  generate_questions?: boolean;
}
