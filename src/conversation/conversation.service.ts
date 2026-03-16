import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, FindOptionsWhere } from 'typeorm';
import { Conversation } from '../database/entities/conversation.entity';
import { Message, MessageRole } from '../database/entities/message.entity';
import { TokenCounterService } from '../token-counter/token-counter.service';
import { STMService } from '../stm/stm.service';
import { IMessage } from '../common/interfaces/message.interface';
import {
  CreateConversationDto,
  CreateMessageDto,
  ListConversationsQueryDto,
  PaginationQueryDto,
} from './dto';

@Injectable()
export class ConversationService {
  constructor(
    @InjectRepository(Conversation)
    private readonly conversationRepo: Repository<Conversation>,
    @InjectRepository(Message)
    private readonly messageRepo: Repository<Message>,
    private readonly tokenCounter: TokenCounterService,
    private readonly stmService: STMService,
  ) {}

  async create(dto: CreateConversationDto): Promise<Conversation> {
    const conversation = this.conversationRepo.create(dto);
    return this.conversationRepo.save(conversation);
  }

  async findAll(query: ListConversationsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: FindOptionsWhere<Conversation> = {};
    if (query.agent_id) {
      where.agent_id = query.agent_id;
    }

    const [data, total] = await this.conversationRepo.findAndCount({
      where,
      order: { created_at: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    return { data, total, page, limit };
  }

  async findOne(id: string): Promise<Conversation> {
    const conversation = await this.conversationRepo.findOne({
      where: { id },
      relations: ['messages', 'summaries'],
    });
    if (!conversation) {
      throw new NotFoundException(`Conversation ${id} not found`);
    }
    return conversation;
  }

  async remove(id: string): Promise<void> {
    const conversation = await this.conversationRepo.findOne({ where: { id } });
    if (!conversation) {
      throw new NotFoundException(`Conversation ${id} not found`);
    }
    await this.conversationRepo.softRemove(conversation);
  }

  async addMessage(conversationId: string, dto: CreateMessageDto): Promise<Message> {
    const conversation = await this.conversationRepo.findOne({
      where: { id: conversationId },
    });
    if (!conversation) {
      throw new NotFoundException(`Conversation ${conversationId} not found`);
    }

    const tokenCount = dto.token_count > 0
      ? dto.token_count
      : this.tokenCounter.countTokens(dto.content);

    const message = this.messageRepo.create({
      ...dto,
      token_count: tokenCount,
      conversation_id: conversationId,
    });
    const saved = await this.messageRepo.save(message);

    await this.tokenCounter.incrementConversationTokenCount(conversationId, tokenCount);

    // Push into STM sliding window
    const stmMessage: IMessage = {
      id: saved.id,
      conversation_id: conversationId,
      role: saved.role,
      content: saved.content,
      token_count: saved.token_count,
      metadata: saved.metadata ?? undefined,
      created_at: saved.created_at,
    };
    await this.stmService.store(conversationId, stmMessage);

    return saved;
  }

  async findMessages(conversationId: string, query: PaginationQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const conversation = await this.conversationRepo.findOne({
      where: { id: conversationId },
    });
    if (!conversation) {
      throw new NotFoundException(`Conversation ${conversationId} not found`);
    }

    const [data, total] = await this.messageRepo.findAndCount({
      where: { conversation_id: conversationId },
      order: { created_at: 'ASC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    return { data, total, page, limit };
  }

  async findOneMessage(conversationId: string, messageId: string): Promise<Message> {
    const message = await this.messageRepo.findOne({
      where: { id: messageId, conversation_id: conversationId },
    });
    if (!message) {
      throw new NotFoundException(
        `Message ${messageId} not found in conversation ${conversationId}`,
      );
    }
    return message;
  }

  /**
   * Check if a conversation has any ingested documents (system messages from ingestion).
   */
  async hasIngestedDocuments(conversationId: string): Promise<boolean> {
    const count = await this.messageRepo.count({
      where: {
        conversation_id: conversationId,
        role: MessageRole.SYSTEM,
      },
    });
    return count > 0;
  }
}
