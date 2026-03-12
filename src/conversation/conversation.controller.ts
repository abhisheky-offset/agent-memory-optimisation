import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Query,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiParam } from '@nestjs/swagger';
import { ConversationService } from './conversation.service';
import {
  CreateConversationDto,
  CreateMessageDto,
  ListConversationsQueryDto,
  PaginationQueryDto,
} from './dto';

@ApiTags('Conversations')
@Controller('conversations')
export class ConversationController {
  constructor(private readonly conversationService: ConversationService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new conversation' })
  create(@Body() dto: CreateConversationDto) {
    return this.conversationService.create(dto);
  }

  @Get()
  @ApiOperation({ summary: 'List conversations' })
  findAll(@Query() query: ListConversationsQueryDto) {
    return this.conversationService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get conversation by ID with messages and summaries' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.conversationService.findOne(id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete a conversation' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.conversationService.remove(id);
  }

  @Post(':conversationId/messages')
  @ApiOperation({ summary: 'Add a message to a conversation' })
  @ApiParam({ name: 'conversationId', type: 'string', format: 'uuid' })
  addMessage(
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @Body() dto: CreateMessageDto,
  ) {
    return this.conversationService.addMessage(conversationId, dto);
  }

  @Get(':conversationId/messages')
  @ApiOperation({ summary: 'List messages in a conversation' })
  @ApiParam({ name: 'conversationId', type: 'string', format: 'uuid' })
  findMessages(
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.conversationService.findMessages(conversationId, query);
  }

  @Get(':conversationId/messages/:messageId')
  @ApiOperation({ summary: 'Get a single message' })
  @ApiParam({ name: 'conversationId', type: 'string', format: 'uuid' })
  @ApiParam({ name: 'messageId', type: 'string', format: 'uuid' })
  findOneMessage(
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
  ) {
    return this.conversationService.findOneMessage(conversationId, messageId);
  }
}
