import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsObject,
  IsEnum,
  IsInt,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MessageRole } from '../../database/entities/message.entity';

export class CreateMessageDto {
  @ApiProperty({ enum: MessageRole, example: MessageRole.USER })
  @IsEnum(MessageRole)
  role: MessageRole;

  @ApiProperty({ example: 'What is the capital of France?' })
  @IsString()
  @IsNotEmpty()
  content: string;

  @ApiProperty({ example: 8 })
  @IsInt()
  @Min(0)
  token_count: number;

  @ApiPropertyOptional({ example: { source: 'web-ui' } })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, any>;
}
