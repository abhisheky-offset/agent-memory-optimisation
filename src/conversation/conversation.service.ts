import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, FindOptionsWhere } from 'typeorm';
import { Conversation } from '../database/entities/conversation.entity';
import { Message } from '../database/entities/message.entity';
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

    const message = this.messageRepo.create({
      ...dto,
      conversation_id: conversationId,
    });
    return this.messageRepo.save(message);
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
}
