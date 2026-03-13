import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { JudgeEvaluation } from './interfaces/evaluation.interface';

const JUDGE_PROMPT = `You are an AI response quality judge. Evaluate the assistant's response given the user's query and the context that was provided to the assistant.

Score each dimension from 0.0 to 1.0:

- **relevance**: Does the response directly address the user's query?
- **accuracy**: Is the information in the response correct and factually consistent with the provided context?
- **completeness**: Does the response cover all aspects of the query? Are there important missing points?
- **coherence**: Is the response well-structured, clear, and easy to understand?

Also provide:
- **overall_score**: Weighted average (relevance: 0.3, accuracy: 0.3, completeness: 0.2, coherence: 0.2)
- **reasoning**: Brief explanation of your evaluation
- **suggestions**: Array of specific improvements (empty if response is good)

Respond ONLY with valid JSON (no markdown, no extra text):
{"relevance": 0.0, "accuracy": 0.0, "completeness": 0.0, "coherence": 0.0, "overall_score": 0.0, "reasoning": "...", "suggestions": ["..."]}`;

@Injectable()
export class LlmJudgeService {
  private readonly logger = new Logger(LlmJudgeService.name);
  private readonly ollamaBaseUrl: string;
  private readonly chatModel: string;

  constructor(private readonly configService: ConfigService) {
    this.ollamaBaseUrl = this.configService.get<string>(
      'ollama.baseUrl',
      'http://localhost:11434',
    );
    this.chatModel = this.configService.get<string>(
      'ollama.chatModel',
      'llama3.1:latest',
    );
  }

  /**
   * Evaluate a response given the user query and context.
   */
  async evaluate(
    userQuery: string,
    assistantResponse: string,
    context?: string,
  ): Promise<JudgeEvaluation> {
    try {
      const userPrompt = this.buildEvalPrompt(userQuery, assistantResponse, context);

      const response = await axios.post(
        `${this.ollamaBaseUrl}/api/chat`,
        {
          model: this.chatModel,
          messages: [
            { role: 'system', content: JUDGE_PROMPT },
            { role: 'user', content: userPrompt },
          ],
          stream: false,
          options: { temperature: 0.1 },
        },
        { timeout: 60000 },
      );

      const raw = response.data.message?.content ?? '{}';
      return this.parseEvaluation(raw);
    } catch (error) {
      this.logger.error(`LLM Judge evaluation failed: ${error.message}`);
      return this.fallbackEvaluation('Evaluation failed: ' + error.message);
    }
  }

  /**
   * Evaluate multiple response pairs in batch.
   */
  async evaluateBatch(
    items: Array<{
      user_query: string;
      assistant_response: string;
      context?: string;
    }>,
  ): Promise<JudgeEvaluation[]> {
    const results = await Promise.allSettled(
      items.map((item) =>
        this.evaluate(item.user_query, item.assistant_response, item.context),
      ),
    );

    return results.map((r) =>
      r.status === 'fulfilled'
        ? r.value
        : this.fallbackEvaluation('Batch evaluation failed'),
    );
  }

  private buildEvalPrompt(
    userQuery: string,
    assistantResponse: string,
    context?: string,
  ): string {
    let prompt = `**User Query:**\n${userQuery}\n\n**Assistant Response:**\n${assistantResponse}`;
    if (context) {
      prompt += `\n\n**Context Provided to Assistant:**\n${context}`;
    }
    return prompt;
  }

  private parseEvaluation(raw: string): JudgeEvaluation {
    try {
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return this.fallbackEvaluation('No JSON in judge response');

      const parsed = JSON.parse(jsonMatch[0]);

      return {
        relevance: this.clamp(parsed.relevance),
        accuracy: this.clamp(parsed.accuracy),
        completeness: this.clamp(parsed.completeness),
        coherence: this.clamp(parsed.coherence),
        overall_score: this.clamp(parsed.overall_score),
        reasoning: String(parsed.reasoning || ''),
        suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions : [],
      };
    } catch {
      return this.fallbackEvaluation('Failed to parse judge response');
    }
  }

  private clamp(value: any): number {
    const num = Number(value) || 0;
    return Math.min(1, Math.max(0, num));
  }

  private fallbackEvaluation(reasoning: string): JudgeEvaluation {
    return {
      relevance: 0,
      accuracy: 0,
      completeness: 0,
      coherence: 0,
      overall_score: 0,
      reasoning,
      suggestions: [],
    };
  }
}
