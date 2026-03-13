import {
  Controller,
  Post,
  Body,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiParam } from '@nestjs/swagger';
import { ChatService } from './chat.service';
import { ChatMessageDto } from './dto/chat-message.dto';
import { ResponseUtil } from '../common/interfaces/api-response.interface';

@ApiTags('Chat')
@Controller('conversations')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Post(':conversationId/chat')
  @ApiOperation({
    summary: 'Send a message and get an AI response (Llama 3.1 via Ollama)',
    description:
      'Saves the user message, retrieves 3-tier memory context, calls Llama 3.1, ' +
      'saves the assistant response, and auto-triggers summarization if needed.',
  })
  @ApiParam({ name: 'conversationId', type: 'string', format: 'uuid' })
  async chat(
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @Body() dto: ChatMessageDto,
  ) {
    const result = await this.chatService.chat(conversationId, dto);
    return ResponseUtil.success(result, 'Chat response generated successfully');
  }
}
