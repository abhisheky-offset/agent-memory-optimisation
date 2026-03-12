import { IsString, IsNotEmpty, IsOptional, IsArray } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateSessionDto {
  @ApiProperty({ example: 'agent-001' })
  @IsString()
  @IsNotEmpty()
  agent_id: string;

  @ApiPropertyOptional({ example: [{ action: 'search', params: {} }] })
  @IsOptional()
  @IsArray()
  plan?: any[];

  @ApiPropertyOptional({ example: { context: 'initial' } })
  @IsOptional()
  state?: Record<string, any>;
}
