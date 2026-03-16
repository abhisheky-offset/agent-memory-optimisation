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

const IMAGE_OCR_PROMPT =
  'Extract ALL text visible in this image. ' +
  'Reproduce the text exactly as it appears, preserving layout, formatting, and structure as much as possible. ' +
  'If the image contains tables, reproduce them in markdown table format. ' +
  'If the image contains handwritten text, transcribe it as accurately as possible and note "[handwritten]" where applicable. ' +
  'If no text is found, respond with "[No text detected in image]".';

const IMAGE_OCR_AND_DESCRIBE_PROMPT =
  'Analyze this image and provide two sections:\n\n' +
  '## Extracted Text\n' +
  'Extract ALL text visible in this image exactly as it appears, preserving layout and structure. ' +
  'If the image contains tables, reproduce them in markdown format. ' +
  'If no text is found, write "[No text detected]".\n\n' +
  '## Description\n' +
  'Describe the visual elements of the image: layout, diagrams, charts, figures, colors, and any non-text content ' +
  'that provides context for understanding the extracted text.';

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
    const ext = this.validateImage(fileName);

    // Convert image to base64 for Ollama multimodal API
    const base64Image = buffer.toString('base64');

    // Generate description using vision model
    const description = await this.callVisionModel(base64Image, IMAGE_DESCRIPTION_PROMPT);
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

  /**
   * Ingest an image using OCR — extract text from the image and store it.
   */
  async ingestOcr(
    conversationId: string,
    buffer: Buffer,
    fileName: string,
  ): Promise<IngestionResult> {
    const ext = this.validateImage(fileName);
    const base64Image = buffer.toString('base64');

    // Extract text using OCR-focused prompt
    const extractedText = await this.callVisionModel(base64Image, IMAGE_OCR_PROMPT);
    const content = `[OCR from image: ${fileName}]\n\n${extractedText}`;
    const tokenCount = this.tokenCounter.countTokens(content);

    const message = await this.conversationService.addMessage(conversationId, {
      role: 'system' as any,
      content,
      token_count: tokenCount,
      metadata: {
        source: 'image-ocr',
        source_type: DataSourceType.IMAGE,
        file_name: fileName,
        image_format: ext,
        extraction_mode: 'ocr',
        vision_model: this.visionModel,
      },
    });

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
      this.logger.warn(`Embedding failed for OCR ${fileName}: ${err.message}`);
    }

    return {
      source_type: DataSourceType.IMAGE,
      file_name: fileName,
      chunks_created: 1,
      embeddings_stored: embeddingsStored,
      metadata: {
        image_format: ext,
        extraction_mode: 'ocr',
        extracted_text_length: extractedText.length,
        vision_model: this.visionModel,
      },
    };
  }

  /**
   * Ingest an image using both OCR and description — extracts text AND describes visual content.
   */
  async ingestFull(
    conversationId: string,
    buffer: Buffer,
    fileName: string,
  ): Promise<IngestionResult> {
    const ext = this.validateImage(fileName);
    const base64Image = buffer.toString('base64');

    // Run OCR + description in a single pass
    const fullAnalysis = await this.callVisionModel(base64Image, IMAGE_OCR_AND_DESCRIBE_PROMPT);
    const content = `[Image analysis: ${fileName}]\n\n${fullAnalysis}`;
    const tokenCount = this.tokenCounter.countTokens(content);

    const message = await this.conversationService.addMessage(conversationId, {
      role: 'system' as any,
      content,
      token_count: tokenCount,
      metadata: {
        source: 'image-full-analysis',
        source_type: DataSourceType.IMAGE,
        file_name: fileName,
        image_format: ext,
        extraction_mode: 'ocr+description',
        vision_model: this.visionModel,
      },
    });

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
      this.logger.warn(`Embedding failed for full analysis ${fileName}: ${err.message}`);
    }

    return {
      source_type: DataSourceType.IMAGE,
      file_name: fileName,
      chunks_created: 1,
      embeddings_stored: embeddingsStored,
      metadata: {
        image_format: ext,
        extraction_mode: 'ocr+description',
        analysis_length: fullAnalysis.length,
        vision_model: this.visionModel,
      },
    };
  }

  private validateImage(fileName: string): string {
    const ext = fileName.split('.').pop()?.toLowerCase();
    if (!SUPPORTED_IMAGE_EXTENSIONS.includes(ext || '')) {
      throw new BadRequestException(
        `Unsupported image format: .${ext}. Supported: ${SUPPORTED_IMAGE_EXTENSIONS.join(', ')}`,
      );
    }
    return ext!;
  }

  private async callVisionModel(base64Image: string, prompt: string): Promise<string> {
    try {
      const response = await axios.post(
        `${this.ollamaBaseUrl}/api/chat`,
        {
          model: this.visionModel,
          messages: [
            {
              role: 'user',
              content: prompt,
              images: [base64Image],
            },
          ],
          stream: false,
          options: { temperature: 0.2 },
        },
        { timeout: 120000 },
      );

      return response.data.message?.content ?? 'Unable to process image.';
    } catch (error) {
      this.logger.error(`Vision model call failed: ${error.message}`);
      return `[Image could not be processed. Model ${this.visionModel} may not be available. Error: ${error.message}]`;
    }
  }

}
