import { IsOptional, IsString } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { PaginationQueryDto } from './pagination-query.dto';

export class ListConversationsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: 'agent-001' })
  @IsOptional()
  @IsString()
  agent_id?: string;
}
