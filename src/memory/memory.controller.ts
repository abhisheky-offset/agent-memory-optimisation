import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiParam, ApiQuery } from '@nestjs/swagger';
import { MemoryRetrievalService } from './memory-retrieval.service';
import { ResponseUtil } from '../common/interfaces/api-response.interface';

@ApiTags('Memory')
@Controller('memory')
export class MemoryController {
  constructor(private readonly memoryService: MemoryRetrievalService) {}

  @Get(':conversationId/context')
  @ApiOperation({ summary: 'Retrieve assembled memory context for a conversation' })
  @ApiParam({ name: 'conversationId', type: 'string', format: 'uuid' })
  @ApiQuery({ name: 'query', required: false, description: 'Query for semantic search' })
  async getContext(
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @Query('query') query?: string,
  ) {
    const context = await this.memoryService.retrieveContext(conversationId, query ?? '');
    return ResponseUtil.success(context, 'Memory context retrieved successfully');
  }

  @Get(':conversationId/context/formatted')
  @ApiOperation({ summary: 'Retrieve formatted memory context as LLM-ready string' })
  @ApiParam({ name: 'conversationId', type: 'string', format: 'uuid' })
  @ApiQuery({ name: 'query', required: false, description: 'Query for semantic search' })
  async getFormattedContext(
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @Query('query') query?: string,
  ) {
    const formatted = await this.memoryService.retrieveFormattedContext(conversationId, query ?? '');
    return ResponseUtil.success(formatted, 'Formatted memory context retrieved successfully');
  }

  @Post(':conversationId/summarize')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Check and trigger summarization if needed' })
  @ApiParam({ name: 'conversationId', type: 'string', format: 'uuid' })
  async summarize(
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
  ) {
    const triggered = await this.memoryService.checkAndSummarize(conversationId);
    return ResponseUtil.success(
      { summarized: triggered },
      triggered ? 'Summarization triggered successfully' : 'Summarization not needed',
    );
  }
}
