import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { RouteType, RouteDecision } from './route-type.enum';

const ROUTER_SYSTEM_PROMPT = `You are a query router for an AI assistant. Your job is to classify the user's message into exactly ONE of these routes:

- "direct": Simple greetings (hi, hello, thanks), small talk, general knowledge questions, or anything that does NOT need prior conversation context to answer.
- "rag": Questions or requests that need context from prior conversation history, documents, or memory to answer properly. This includes follow-up questions, references to past discussions, or domain-specific queries.
- "summarize": The user is explicitly asking for a summary, recap, or overview of the conversation or a topic discussed earlier.
- "clarify": The message is too vague, ambiguous, or incomplete to determine intent. The assistant should ask for clarification.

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
  async classify(userMessage: string): Promise<RouteDecision> {
    try {
      const response = await axios.post(
        `${this.ollamaBaseUrl}/api/chat`,
        {
          model: this.chatModel,
          messages: [
            { role: 'system', content: ROUTER_SYSTEM_PROMPT },
            { role: 'user', content: userMessage },
          ],
          stream: false,
          options: { temperature: 0.1 },
        },
        { timeout: 30000 },
      );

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
      return this.fallbackDecision('Router classification error, defaulting to RAG');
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
      const confidence = Math.min(1, Math.max(0, Number(parsed.confidence) || 0));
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
