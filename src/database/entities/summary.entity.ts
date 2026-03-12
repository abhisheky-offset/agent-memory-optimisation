import { Entity, Column, ManyToOne, JoinColumn, Index } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { Conversation } from './conversation.entity';

@Entity('summaries')
@Index(['conversation_id', 'created_at'])
export class Summary extends BaseEntity {
  @Column()
  conversation_id: string;

  @Column({ type: 'text' })
  intent: string;

  @Column({ type: 'jsonb', default: [] })
  decisions: string[];

  @Column({ type: 'jsonb', default: [] })
  open_tasks: string[];

  @Column({ type: 'jsonb', default: [] })
  context_notes: string[];

  @Column({ type: 'text' })
  content: string;

  @Column({ type: 'int' })
  token_count: number;

  @Column({ type: 'uuid', nullable: true })
  from_message_id: string | null;

  @Column({ type: 'uuid', nullable: true })
  to_message_id: string | null;

  @ManyToOne(() => Conversation, (conversation) => conversation.summaries, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'conversation_id' })
  conversation: Conversation;
}
