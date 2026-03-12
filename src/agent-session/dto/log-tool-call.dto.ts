import { IsString, IsNotEmpty, IsObject, IsInt, Min } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class LogToolCallDto {
  @ApiProperty({ example: 'search-abc-123' })
  @IsString()
  @IsNotEmpty()
  idempotency_key: string;

  @ApiProperty({ example: 'web_search' })
  @IsString()
  @IsNotEmpty()
  tool_name: string;

  @ApiProperty({ example: { query: 'NestJS best practices' } })
  @IsObject()
  input: Record<string, any>;

  @ApiProperty({ example: 0 })
  @IsInt()
  @Min(0)
  step_index: number;
}
