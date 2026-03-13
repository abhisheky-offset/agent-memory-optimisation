import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';

const KEYWORD_PROMPT = `You are a keyword extraction engine. Given a text chunk, extract the most important keywords and key phrases that would be useful for search and retrieval.

Rules:
- Extract 5-15 keywords/phrases depending on content length
- Include both single words and multi-word phrases
- Prioritize domain-specific terms, proper nouns, and technical concepts
- Exclude common stop words and generic terms

Respond ONLY with valid JSON (no markdown, no extra text):
{"keywords": ["keyword1", "keyword2", "key phrase 1", ...]}`;

@Injectable()
export class KeywordExtractorService {
  private readonly logger = new Logger(KeywordExtractorService.name);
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
   * Extract keywords from a text chunk using LLM.
   */
  async extract(text: string): Promise<string[]> {
    try {
      const response = await axios.post(
        `${this.ollamaBaseUrl}/api/chat`,
        {
          model: this.chatModel,
          messages: [
            { role: 'system', content: KEYWORD_PROMPT },
            { role: 'user', content: text },
          ],
          stream: false,
          options: { temperature: 0.1 },
        },
        { timeout: 30000 },
      );

      const raw = response.data.message?.content ?? '{}';
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return this.fallbackExtract(text);

      const parsed = JSON.parse(jsonMatch[0]);
      return Array.isArray(parsed.keywords) ? parsed.keywords : this.fallbackExtract(text);
    } catch (error) {
      this.logger.warn(`LLM keyword extraction failed: ${error.message}, using fallback`);
      return this.fallbackExtract(text);
    }
  }

  /**
   * Batch extract keywords for multiple chunks.
   */
  async extractBatch(texts: string[]): Promise<string[][]> {
    const results = await Promise.allSettled(
      texts.map((text) => this.extract(text)),
    );

    return results.map((r) =>
      r.status === 'fulfilled' ? r.value : [],
    );
  }

  /**
   * Simple statistical fallback: extract most frequent meaningful words.
   */
  private fallbackExtract(text: string): string[] {
    const stopWords = new Set([
      'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
      'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could',
      'should', 'may', 'might', 'can', 'shall', 'to', 'of', 'in', 'for',
      'on', 'with', 'at', 'by', 'from', 'as', 'into', 'through', 'during',
      'before', 'after', 'above', 'below', 'between', 'out', 'off', 'over',
      'under', 'again', 'further', 'then', 'once', 'here', 'there', 'when',
      'where', 'why', 'how', 'all', 'each', 'every', 'both', 'few', 'more',
      'most', 'other', 'some', 'such', 'no', 'nor', 'not', 'only', 'own',
      'same', 'so', 'than', 'too', 'very', 'just', 'because', 'but', 'and',
      'or', 'if', 'while', 'about', 'this', 'that', 'these', 'those', 'it',
      'its', 'i', 'you', 'he', 'she', 'we', 'they', 'me', 'him', 'her',
      'us', 'them', 'my', 'your', 'his', 'our', 'their', 'what', 'which',
    ]);

    const words = text
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2 && !stopWords.has(w));

    const freq = new Map<string, number>();
    for (const word of words) {
      freq.set(word, (freq.get(word) || 0) + 1);
    }

    return [...freq.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([word]) => word);
  }
}
