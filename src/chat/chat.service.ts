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
import { STMService } from '../stm/stm.service';
import { ConditionalRouterService } from '../router/conditional-router.service';
import { RouteType, RouteDecision } from '../router/route-type.enum';
import { Message } from '../database/entities/message.entity';
import { ChatMessageDto } from './dto/chat-message.dto';

const DEFAULT_SYSTEM_PROMPT =
  'You are a helpful AI assistant. Use the provided context from previous conversations ' +
  'to give informed, accurate responses. If context is provided, reference it when relevant. ' +
  'Be concise but thorough.';

const DIRECT_SYSTEM_PROMPT =
  'You are a helpful AI assistant. Respond directly and concisely to the user. ' +
  'No prior conversation context is needed for this message.';

const SUMMARIZE_SYSTEM_PROMPT =
  'You are a helpful AI assistant. The user is asking for a summary of the conversation. ' +
  'Use the provided conversation context to generate a clear, structured summary. ' +
  'Highlight key topics, decisions, and any open items.';

const CLARIFY_SYSTEM_PROMPT =
  'You are a helpful AI assistant. The user\'s message is unclear or ambiguous. ' +
  'Politely ask for clarification while suggesting what you think they might be asking about.';

export interface ChatResponse {
  user_message: Message;
  assistant_message: Message;
  route: {
    type: RouteType;
    confidence: number;
    reasoning: string;
  };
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
    private readonly stmService: STMService,
    private readonly router: ConditionalRouterService,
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

    // 2. Generate embedding for user message (fire-and-forget)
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

    // 3. Route the query (check if conversation has ingested documents and message count to guide routing)
    const [hasDocuments, stmLength] = await Promise.all([
      this.conversationService.hasIngestedDocuments(conversationId),
      this.stmService.getLength(conversationId),
    ]);
    const routeDecision = await this.router.classify(dto.content, hasDocuments, stmLength);

    // 4. Process based on route
    let assistantContent: string;
    let memoryContext: MemoryContext;

    switch (routeDecision.route) {
      case RouteType.DIRECT:
        ({ assistantContent, memoryContext } = await this.handleDirect(dto));
        break;

      case RouteType.SUMMARIZE:
        ({ assistantContent, memoryContext } = await this.handleSummarize(
          conversationId,
          dto,
        ));
        break;

      case RouteType.CLARIFY:
        ({ assistantContent, memoryContext } = await this.handleClarify(dto));
        break;

      case RouteType.RAG:
      default:
        ({ assistantContent, memoryContext } = await this.handleRag(
          conversationId,
          dto,
        ));
        break;
    }

    // 5. Save assistant message
    const assistantTokenCount = this.tokenCounter.countTokens(assistantContent);
    const assistantMessage = await this.conversationService.addMessage(
      conversationId,
      {
        role: 'assistant' as any,
        content: assistantContent,
        token_count: assistantTokenCount,
        metadata: {
          source: 'ollama',
          model: this.chatModel,
          route: routeDecision.route,
        },
      },
    );

    // 6. Generate embedding for assistant message (fire-and-forget)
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

    // 7. Check if summarization is needed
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
      route: {
        type: routeDecision.route,
        confidence: routeDecision.confidence,
        reasoning: routeDecision.reasoning,
      },
      memory_used: {
        stm_count: memoryContext.stm.length,
        summary_count: memoryContext.summaries.length,
        vector_count: memoryContext.vector_results.length,
        total_tokens_used: memoryContext.totalTokensUsed,
      },
      summarization_triggered: summarizationTriggered,
    };
  }

  // ─── Route Handlers ──────────────────────────────────────

  /**
   * DIRECT: No memory retrieval — just answer the question directly.
   */
  private async handleDirect(
    dto: ChatMessageDto,
  ): Promise<{ assistantContent: string; memoryContext: MemoryContext }> {
    const systemPrompt = dto.system_prompt || DIRECT_SYSTEM_PROMPT;
    const messages = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: dto.content },
    ];

    const temperature = dto.temperature ?? 0.7;
    const assistantContent = await this.callOllama(messages, temperature);

    return {
      assistantContent,
      memoryContext: this.emptyMemoryContext(),
    };
  }

  /**
   * RAG: Full memory retrieval pipeline — STM + summaries + vector search.
   */
  private async handleRag(
    conversationId: string,
    dto: ChatMessageDto,
  ): Promise<{ assistantContent: string; memoryContext: MemoryContext }> {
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
      memoryContext = this.emptyMemoryContext();
    }

    const systemPrompt = dto.system_prompt || DEFAULT_SYSTEM_PROMPT;
    const messages = this.buildPromptMessages(
      systemPrompt,
      memoryContext,
      dto.content,
    );

    const temperature = dto.temperature ?? 0.7;
    const assistantContent = await this.callOllama(messages, temperature);

    return { assistantContent, memoryContext };
  }

  /**
   * SUMMARIZE: Retrieve full context and ask LLM to summarize.
   */
  private async handleSummarize(
    conversationId: string,
    dto: ChatMessageDto,
  ): Promise<{ assistantContent: string; memoryContext: MemoryContext }> {
    let memoryContext: MemoryContext;
    try {
      memoryContext = await this.memoryService.retrieveContext(
        conversationId,
        dto.content,
      );
    } catch (err) {
      this.logger.warn(
        `Memory retrieval failed for summarize: ${err.message}`,
      );
      memoryContext = this.emptyMemoryContext();
    }

    const systemPrompt = dto.system_prompt || SUMMARIZE_SYSTEM_PROMPT;
    const messages = this.buildPromptMessages(
      systemPrompt,
      memoryContext,
      dto.content,
    );

    const temperature = dto.temperature ?? 0.3; // Lower temperature for summaries
    const assistantContent = await this.callOllama(messages, temperature);

    return { assistantContent, memoryContext };
  }

  /**
   * CLARIFY: No memory retrieval — ask the user for clarification.
   */
  private async handleClarify(
    dto: ChatMessageDto,
  ): Promise<{ assistantContent: string; memoryContext: MemoryContext }> {
    const systemPrompt = dto.system_prompt || CLARIFY_SYSTEM_PROMPT;
    const messages = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: dto.content },
    ];

    const temperature = dto.temperature ?? 0.5;
    const assistantContent = await this.callOllama(messages, temperature);

    return {
      assistantContent,
      memoryContext: this.emptyMemoryContext(),
    };
  }

  // ─── Helpers ─────────────────────────────────────────────

  private emptyMemoryContext(): MemoryContext {
    return {
      stm: [],
      summaries: [],
      vector_results: [],
      token_budget: this.tokenCounter.allocateBudget(),
      totalTokensUsed: 0,
    };
  }

  private buildPromptMessages(
    systemPrompt: string,
    memory: MemoryContext,
    userMessage: string,
  ): Array<{ role: string; content: string }> {
    const messages: Array<{ role: string; content: string }> = [];

    let system = systemPrompt;

    if (memory.summaries.length > 0) {
      system +=
        '\n\n## Previous Context (Summaries)\n' +
        memory.summaries.map((s) => s.content).join('\n\n');
    }

    if (memory.vector_results.length > 0) {
      system +=
        '\n\n## Relevant Past Messages\n' +
        memory.vector_results.map((v) => v.content).join('\n');
    }

    messages.push({ role: 'system', content: system });

    for (const msg of memory.stm) {
      messages.push({ role: 'user', content: msg.content });
    }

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
        { timeout: 1000000 },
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
