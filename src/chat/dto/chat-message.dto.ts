import { IsString, IsNotEmpty, IsOptional, IsNumber, Min, Max } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ChatMessageDto {
  @ApiProperty({ description: 'The user message content', example: 'What is retrieval-augmented generation?' })
  @IsString()
  @IsNotEmpty()
  content: string;

  @ApiPropertyOptional({
    description: 'System prompt to set the AI personality',
    example: 'You are a helpful AI assistant with expertise in software engineering.',
  })
  @IsString()
  @IsOptional()
  system_prompt?: string;

  @ApiPropertyOptional({ description: 'Temperature for response generation (0-1)', example: 0.7 })
  @IsNumber()
  @IsOptional()
  @Min(0)
  @Max(1)
  temperature?: number;
}
