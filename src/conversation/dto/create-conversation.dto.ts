import { IsString, IsNotEmpty, IsOptional, IsObject } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateConversationDto {
  @ApiProperty({ example: 'agent-001' })
  @IsString()
  @IsNotEmpty()
  agent_id: string;

  @ApiPropertyOptional({ example: { user: 'test-user', purpose: 'debugging-session' } })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, any>;
}
