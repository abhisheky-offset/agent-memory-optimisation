import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { ConversationService } from '../conversation/conversation.service';
import { EmbeddingService } from '../embedding/embedding.service';
import { TokenCounterService } from '../token-counter/token-counter.service';
import { DataSourceType, IngestionResult } from './interfaces/ingestion.interface';

const SUPPORTED_IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'];

const IMAGE_DESCRIPTION_PROMPT =
  'Describe this image in detail for a knowledge retrieval system. ' +
  'Include: what the image shows, any text visible, data/charts/diagrams if present, ' +
  'and key information that would be useful for answering questions about this content. ' +
  'Be thorough but concise.';

@Injectable()
export class ImageIngestionService {
  private readonly logger = new Logger(ImageIngestionService.name);
  private readonly ollamaBaseUrl: string;
  private readonly visionModel: string;

  constructor(
    private readonly conversationService: ConversationService,
    private readonly embeddingService: EmbeddingService,
    private readonly tokenCounter: TokenCounterService,
    private readonly configService: ConfigService,
  ) {
    this.ollamaBaseUrl = this.configService.get<string>(
      'ollama.baseUrl',
      'http://localhost:11434',
    );
    // llava or similar multimodal model for image description
    this.visionModel = this.configService.get<string>(
      'ollama.visionModel',
      'llava',
    );
  }

  /**
   * Ingest an image by generating a text description via multimodal LLM,
   * then storing the description as an embeddable message.
   */
  async ingest(
    conversationId: string,
    buffer: Buffer,
    fileName: string,
  ): Promise<IngestionResult> {
    const ext = fileName.split('.').pop()?.toLowerCase();
    if (!SUPPORTED_IMAGE_EXTENSIONS.includes(ext || '')) {
      throw new BadRequestException(
        `Unsupported image format: .${ext}. Supported: ${SUPPORTED_IMAGE_EXTENSIONS.join(', ')}`,
      );
    }

    // Convert image to base64 for Ollama multimodal API
    const base64Image = buffer.toString('base64');

    // Generate description using vision model
    const description = await this.describeImage(base64Image);
    const content = `[Image: ${fileName}]\n\n${description}`;
    const tokenCount = this.tokenCounter.countTokens(content);

    // Store as message
    const message = await this.conversationService.addMessage(conversationId, {
      role: 'system' as any,
      content,
      token_count: tokenCount,
      metadata: {
        source: 'image-ingestion',
        source_type: DataSourceType.IMAGE,
        file_name: fileName,
        image_format: ext,
        description_model: this.visionModel,
      },
    });

    // Store embedding
    let embeddingsStored = 0;
    try {
      await this.embeddingService.store(conversationId, {
        id: message.id,
        conversation_id: conversationId,
        role: message.role,
        content,
        token_count: tokenCount,
        created_at: message.created_at,
      });
      embeddingsStored = 1;
    } catch (err) {
      this.logger.warn(`Embedding failed for image ${fileName}: ${err.message}`);
    }

    return {
      source_type: DataSourceType.IMAGE,
      file_name: fileName,
      chunks_created: 1,
      embeddings_stored: embeddingsStored,
      metadata: {
        image_format: ext,
        description_length: description.length,
        vision_model: this.visionModel,
      },
    };
  }

  private async describeImage(base64Image: string): Promise<string> {
    try {
      const response = await axios.post(
        `${this.ollamaBaseUrl}/api/chat`,
        {
          model: this.visionModel,
          messages: [
            {
              role: 'user',
              content: IMAGE_DESCRIPTION_PROMPT,
              images: [base64Image],
            },
          ],
          stream: false,
          options: { temperature: 0.2 },
        },
        { timeout: 120000 },
      );

      return response.data.message?.content ?? 'Unable to describe image.';
    } catch (error) {
      this.logger.error(`Image description failed: ${error.message}`);
      return `[Image could not be described. Model ${this.visionModel} may not be available. Error: ${error.message}]`;
    }
  }
}
