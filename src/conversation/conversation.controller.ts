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
import { ResponseUtil } from '../common/interfaces/api-response.interface';

@ApiTags('Conversations')
@Controller('conversations')
export class ConversationController {
  constructor(private readonly conversationService: ConversationService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new conversation' })
  async create(@Body() dto: CreateConversationDto) {
    const conversation = await this.conversationService.create(dto);
    return ResponseUtil.success(conversation, 'Conversation created successfully');
  }

  @Get()
  @ApiOperation({ summary: 'List conversations' })
  async findAll(@Query() query: ListConversationsQueryDto) {
    const { data, total, page, limit } = await this.conversationService.findAll(query);
    return ResponseUtil.paginated(data, total, page, limit, 'Conversations retrieved successfully');
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get conversation by ID with messages and summaries' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    const conversation = await this.conversationService.findOne(id);
    return ResponseUtil.success(conversation, 'Conversation retrieved successfully');
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Soft-delete a conversation' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.conversationService.remove(id);
    return ResponseUtil.success(null, 'Conversation deleted successfully');
  }

  @Post(':conversationId/messages')
  @ApiOperation({ summary: 'Add a message to a conversation' })
  @ApiParam({ name: 'conversationId', type: 'string', format: 'uuid' })
  async addMessage(
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @Body() dto: CreateMessageDto,
  ) {
    const message = await this.conversationService.addMessage(conversationId, dto);
    return ResponseUtil.success(message, 'Message added successfully');
  }

  @Get(':conversationId/messages')
  @ApiOperation({ summary: 'List messages in a conversation' })
  @ApiParam({ name: 'conversationId', type: 'string', format: 'uuid' })
  async findMessages(
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @Query() query: PaginationQueryDto,
  ) {
    const { data, total, page, limit } = await this.conversationService.findMessages(conversationId, query);
    return ResponseUtil.paginated(data, total, page, limit, 'Messages retrieved successfully');
  }

  @Get(':conversationId/messages/:messageId')
  @ApiOperation({ summary: 'Get a single message' })
  @ApiParam({ name: 'conversationId', type: 'string', format: 'uuid' })
  @ApiParam({ name: 'messageId', type: 'string', format: 'uuid' })
  async findOneMessage(
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
  ) {
    const message = await this.conversationService.findOneMessage(conversationId, messageId);
    return ResponseUtil.success(message, 'Message retrieved successfully');
  }
}
