import { registerAs } from '@nestjs/config';

export const ollamaConfig = registerAs('ollama', () => ({
  baseUrl: process.env.OLLAMA_BASE_URL || 'http://localhost:11434',
  chatModel: process.env.OLLAMA_CHAT_MODEL || 'llama3.1:latest',
  embeddingModel: process.env.OLLAMA_EMBEDDING_MODEL || 'nomic-embed-text',
  visionModel: process.env.OLLAMA_VISION_MODEL || 'llava',
}));
