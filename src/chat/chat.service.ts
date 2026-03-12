import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { ConversationService } from '../conversation/conversation.service';
import {
  MemoryRetrievalService,
  MemoryContext,
} from '../memory/memory-retrieval.service';
import { TokenCounterService } from '../token-counter/token-counter.service';
import { EmbeddingService } from '../embedding/embedding.service';
import { Message } from '../database/entities/message.entity';
import { ChatMessageDto } from './dto/chat-message.dto';

const DEFAULT_SYSTEM_PROMPT =
  'You are a helpful AI assistant. Use the provided context from previous conversations ' +
  'to give informed, accurate responses. If context is provided, reference it when relevant. ' +
  'Be concise but thorough.';

export interface ChatResponse {
  user_message: Message;
  assistant_message: Message;
  memory_used: {
    stm_count: number;
    summary_count: number;
    vector_count: number;
    total_tokens_used: number;
  };
  summarization_triggered: boolean;
}

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);
  private readonly ollamaBaseUrl: string;
  private readonly chatModel: string;

  constructor(
    private readonly conversationService: ConversationService,
    private readonly memoryService: MemoryRetrievalService,
    private readonly tokenCounter: TokenCounterService,
    private readonly embeddingService: EmbeddingService,
    private readonly configService: ConfigService,
  ) {
    this.ollamaBaseUrl = this.configService.get<string>(
      'ollama.baseUrl',
      'http://localhost:11434',
    );
    this.chatModel = this.configService.get<string>(
      'ollama.chatModel',
      'llama3.1:latest',
    );
  }

  async chat(
    conversationId: string,
    dto: ChatMessageDto,
  ): Promise<ChatResponse> {
    // 1. Save user message
    const userTokenCount = this.tokenCounter.countTokens(dto.content);
    const userMessage = await this.conversationService.addMessage(
      conversationId,
      {
        role: 'user' as any,
        content: dto.content,
        token_count: userTokenCount,
        metadata: { source: 'chat-api' },
      },
    );

    // 2. Generate embedding for user message (for future vector retrieval)
    this.embeddingService
      .store(conversationId, {
        id: userMessage.id,
        conversation_id: conversationId,
        role: userMessage.role,
        content: userMessage.content,
        token_count: userMessage.token_count,
        created_at: userMessage.created_at,
      })
      .catch((err) =>
        this.logger.warn(`Embedding generation failed: ${err.message}`),
      );

    // 3. Retrieve memory context (3-tier)
    let memoryContext: MemoryContext;
    try {
      memoryContext = await this.memoryService.retrieveContext(
        conversationId,
        dto.content,
      );
    } catch (err) {
      this.logger.warn(
        `Memory retrieval failed, proceeding without context: ${err.message}`,
      );
      memoryContext = {
        stm: [],
        summaries: [],
        vectors: [],
        allocation: this.tokenCounter.allocateBudget(),
        totalTokensUsed: 0,
      };
    }

    // 4. Build prompt with memory context
    const systemPrompt = dto.system_prompt || DEFAULT_SYSTEM_PROMPT;
    const messages = this.buildPromptMessages(
      systemPrompt,
      memoryContext,
      dto.content,
    );

    // 5. Call Ollama (Llama 3.1)
    const temperature = dto.temperature ?? 0.7;
    const assistantContent = await this.callOllama(messages, temperature);

    // 6. Save assistant message
    const assistantTokenCount = this.tokenCounter.countTokens(assistantContent);
    const assistantMessage = await this.conversationService.addMessage(
      conversationId,
      {
        role: 'assistant' as any,
        content: assistantContent,
        token_count: assistantTokenCount,
        metadata: { source: 'ollama', model: this.chatModel },
      },
    );

    // 7. Generate embedding for assistant message
    this.embeddingService
      .store(conversationId, {
        id: assistantMessage.id,
        conversation_id: conversationId,
        role: assistantMessage.role,
        content: assistantMessage.content,
        token_count: assistantMessage.token_count,
        created_at: assistantMessage.created_at,
      })
      .catch((err) =>
        this.logger.warn(`Embedding generation failed: ${err.message}`),
      );

    // 8. Check if summarization is needed
    let summarizationTriggered = false;
    try {
      summarizationTriggered =
        await this.memoryService.checkAndSummarize(conversationId);
      if (summarizationTriggered) {
        this.logger.log(
          `Summarization triggered for conversation ${conversationId}`,
        );
      }
    } catch (err) {
      this.logger.warn(`Summarization check failed: ${err.message}`);
    }

    return {
      user_message: userMessage,
      assistant_message: assistantMessage,
      memory_used: {
        stm_count: memoryContext.stm.length,
        summary_count: memoryContext.summaries.length,
        vector_count: memoryContext.vectors.length,
        total_tokens_used: memoryContext.totalTokensUsed,
      },
      summarization_triggered: summarizationTriggered,
    };
  }

  private buildPromptMessages(
    systemPrompt: string,
    memory: MemoryContext,
    userMessage: string,
  ): Array<{ role: string; content: string }> {
    const messages: Array<{ role: string; content: string }> = [];

    // System prompt with memory context
    let system = systemPrompt;

    // Append summaries as context
    if (memory.summaries.length > 0) {
      system +=
        '\n\n## Previous Context (Summaries)\n' +
        memory.summaries.map((s) => s.content).join('\n\n');
    }

    // Append vector search results as relevant context
    if (memory.vectors.length > 0) {
      system +=
        '\n\n## Relevant Past Messages\n' +
        memory.vectors.map((v) => v.content).join('\n');
    }

    messages.push({ role: 'system', content: system });

    // Add recent conversation from STM as context
    for (const msg of memory.stm) {
      messages.push({ role: 'user', content: msg.content });
    }

    // Add the current user message
    messages.push({ role: 'user', content: userMessage });

    return messages;
  }

  private async callOllama(
    messages: Array<{ role: string; content: string }>,
    temperature: number,
  ): Promise<string> {
    try {
      const response = await axios.post(
        `${this.ollamaBaseUrl}/api/chat`,
        {
          model: this.chatModel,
          messages,
          stream: false,
          options: { temperature },
        },
        { timeout: 1000000 }, // 10 min timeout for local model
      );

      return response.data.message?.content ?? '';
    } catch (error) {
      this.logger.error(`Ollama chat failed: ${error.message}`);
      throw new Error(
        `Failed to get response from Ollama. Ensure Ollama is running with model ${this.chatModel}. Error: ${error.message}`,
      );
    }
  }
}
