import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { RouteType, RouteDecision } from './route-type.enum';

const ROUTER_SYSTEM_PROMPT = `You are a query router for an AI assistant with a memory system. Your job is to classify the user's message into exactly ONE of these routes:

- "direct": ONLY for simple greetings (hi, hello, thanks) or small talk with NO reference to prior conversation. Use this very sparingly.
- "rag": Use this for almost everything else. This includes: any factual question, any statement providing information, any follow-up or reference to previous messages, any question that MIGHT benefit from prior conversation context. When in doubt, ALWAYS choose "rag".
- "summarize": The user is explicitly asking for a summary, recap, or overview of the conversation or a topic discussed earlier.
- "clarify": The message is too vague, ambiguous, or incomplete to determine intent.

IMPORTANT: The assistant has a memory system that stores conversation history. Even general knowledge questions should use "rag" because the user may have discussed related topics earlier. Only use "direct" for pure greetings like "hi" or "thanks". Statements providing facts or information should ALWAYS be "rag" so the memory system can provide relevant context.

Respond ONLY with valid JSON in this exact format (no markdown, no extra text):
{"route": "<route>", "confidence": <0.0-1.0>, "reasoning": "<brief explanation>"}`;

const ROUTER_SYSTEM_PROMPT_WITH_DOCS = `You are a query router for an AI assistant with a memory system AND ingested documents. Your job is to classify the user's message into exactly ONE of these routes:

- "direct": ONLY simple greetings (hi, hello, thanks) or small talk. Almost nothing should be "direct" since documents are loaded.
- "rag": Use this for virtually everything. ANY question, statement, or request should use "rag" to check documents and conversation history. This includes factual questions, follow-ups, references to past discussions, and domain-specific queries.
- "summarize": The user is explicitly asking for a summary, recap, or overview.
- "clarify": The message is too vague, ambiguous, or incomplete to determine intent.

CRITICAL: Documents and conversation history are loaded. ALWAYS prefer "rag" unless the message is a pure greeting like "hi" or "thanks".

Respond ONLY with valid JSON in this exact format (no markdown, no extra text):
{"route": "<route>", "confidence": <0.0-1.0>, "reasoning": "<brief explanation>"}`;

@Injectable()
export class ConditionalRouterService {
  private readonly logger = new Logger(ConditionalRouterService.name);
  private readonly ollamaBaseUrl: string;
  private readonly chatModel: string;
  private readonly confidenceThreshold: number;

  constructor(private readonly configService: ConfigService) {
    this.ollamaBaseUrl = this.configService.get<string>(
      'ollama.baseUrl',
      'http://localhost:11434',
    );
    this.chatModel = this.configService.get<string>(
      'ollama.chatModel',
      'llama3.1:latest',
    );
    this.confidenceThreshold = this.configService.get<number>(
      'router.confidenceThreshold',
      0.6,
    );
  }

  /**
   * Classify a user query into a route type using LLM.
   * Falls back to RAG route if classification fails or confidence is low.
   */
  async classify(
    userMessage: string,
    hasDocuments = false,
    messageCount = 0,
  ): Promise<RouteDecision> {
    try {
      const systemPrompt = hasDocuments
        ? ROUTER_SYSTEM_PROMPT_WITH_DOCS
        : ROUTER_SYSTEM_PROMPT;

      // Add conversation context hint so the router knows there's history
      let contextHint = '';
      if (messageCount > 0) {
        contextHint = `\n[Context: This conversation already has ${messageCount} messages. The user may be referencing earlier parts of the conversation.]`;
      }

      const response = await axios.post(`${this.ollamaBaseUrl}/api/chat`, {
        model: this.chatModel,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userMessage + contextHint },
        ],
        stream: false,
        options: { temperature: 0.1 },
      });

      const raw = response.data.message?.content ?? '';
      const decision = this.parseRouteDecision(raw);

      this.logger.log(
        `Route: ${decision.route} (confidence: ${decision.confidence}) — "${userMessage.substring(0, 80)}"`,
      );

      // Fall back to RAG if confidence is too low
      if (decision.confidence < this.confidenceThreshold) {
        this.logger.warn(
          `Low confidence (${decision.confidence}), falling back to RAG`,
        );
        return {
          route: RouteType.RAG,
          confidence: decision.confidence,
          reasoning: `Low confidence fallback. Original: ${decision.reasoning}`,
        };
      }

      return decision;
    } catch (error) {
      this.logger.error(`Router classification failed: ${error.message}`);
      return this.fallbackDecision(
        'Router classification error, defaulting to RAG',
      );
    }
  }

  private parseRouteDecision(raw: string): RouteDecision {
    try {
      // Extract JSON from possible markdown wrapping
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        return this.fallbackDecision('No JSON found in router response');
      }

      const parsed = JSON.parse(jsonMatch[0]);
      const route = this.validateRoute(parsed.route);
      const confidence = Math.min(
        1,
        Math.max(0, Number(parsed.confidence) || 0),
      );
      const reasoning = String(parsed.reasoning || '');

      return { route, confidence, reasoning };
    } catch {
      return this.fallbackDecision('Failed to parse router response');
    }
  }

  private validateRoute(route: string): RouteType {
    const normalized = String(route).toLowerCase().trim();
    if (Object.values(RouteType).includes(normalized as RouteType)) {
      return normalized as RouteType;
    }
    return RouteType.RAG;
  }

  private fallbackDecision(reasoning: string): RouteDecision {
    return {
      route: RouteType.RAG,
      confidence: 0.5,
      reasoning,
    };
  }
}
