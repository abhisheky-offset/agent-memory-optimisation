import { IsObject, IsString, IsIn } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CompleteToolCallDto {
  @ApiProperty({ example: { results: ['item1', 'item2'] } })
  @IsObject()
  output: Record<string, any>;

  @ApiProperty({ enum: ['completed', 'failed'], example: 'completed' })
  @IsString()
  @IsIn(['completed', 'failed'])
  status: string;
}
