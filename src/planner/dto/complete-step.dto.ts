import { IsInt, IsBoolean, IsOptional, IsString, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CompleteStepDto {
  @ApiProperty({ description: 'Index of the step that was completed' })
  @IsInt()
  @Min(0)
  step_index: number;

  @ApiProperty({ description: 'Whether the step succeeded' })
  @IsBoolean()
  success: boolean;

  @ApiPropertyOptional({ description: 'Output data from the step' })
  @IsOptional()
  output?: any;

  @ApiPropertyOptional({ description: 'Error message if the step failed' })
  @IsOptional()
  @IsString()
  error?: string;
}
