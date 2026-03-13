import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';

const QUESTION_PROMPT = `You are a question generation engine for a retrieval-augmented generation (RAG) system. Given a text chunk, generate questions that a user might ask which this content would answer.

These questions will be used for Hypothetical Document Embeddings (HyDE) — they improve retrieval by matching user queries to pre-generated questions.

Rules:
- Generate 3-7 questions depending on content richness
- Questions should be natural, as a real user would ask them
- Cover different aspects and levels of detail from the content
- Include both factual and conceptual questions
- Avoid yes/no questions — prefer "what", "how", "why", "explain" style

Respond ONLY with valid JSON (no markdown, no extra text):
{"questions": ["Question 1?", "Question 2?", ...]}`;

@Injectable()
export class QuestionGeneratorService {
  private readonly logger = new Logger(QuestionGeneratorService.name);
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
   * Generate hypothetical questions from a text chunk for HyDE embeddings.
   */
  async generate(text: string): Promise<string[]> {
    try {
      const response = await axios.post(
        `${this.ollamaBaseUrl}/api/chat`,
        {
          model: this.chatModel,
          messages: [
            { role: 'system', content: QUESTION_PROMPT },
            { role: 'user', content: text },
          ],
          stream: false,
          options: { temperature: 0.3 },
        },
        { timeout: 30000 },
      );

      const raw = response.data.message?.content ?? '{}';
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return [];

      const parsed = JSON.parse(jsonMatch[0]);
      return Array.isArray(parsed.questions) ? parsed.questions : [];
    } catch (error) {
      this.logger.warn(`Question generation failed: ${error.message}`);
      return [];
    }
  }

  /**
   * Batch generate questions for multiple chunks.
   */
  async generateBatch(texts: string[]): Promise<string[][]> {
    const results = await Promise.allSettled(
      texts.map((text) => this.generate(text)),
    );

    return results.map((r) =>
      r.status === 'fulfilled' ? r.value : [],
    );
  }
}
