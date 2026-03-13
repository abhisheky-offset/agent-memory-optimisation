import { IsString, IsOptional, IsArray, IsInt, Min, Max } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class GeneratePlanDto {
  @ApiProperty({ description: 'The goal to generate a plan for' })
  @IsString()
  goal: string;

  @ApiPropertyOptional({ description: 'Additional context for plan generation' })
  @IsOptional()
  @IsString()
  context?: string;

  @ApiPropertyOptional({
    description: 'List of available tool names the planner can use',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  available_tools?: string[];

  @ApiPropertyOptional({ description: 'Maximum number of steps (default 6)', default: 6 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  max_steps?: number;
}
