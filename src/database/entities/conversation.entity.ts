import { Entity, Column, OneToMany, Index } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { Message } from './message.entity';
import { Summary } from './summary.entity';

@Entity('conversations')
export class Conversation extends BaseEntity {
  @Index()
  @Column()
  agent_id: string;

  @Column({ type: 'jsonb', nullable: true })
  metadata: Record<string, any> | null;

  @OneToMany(() => Message, (message) => message.conversation, {
    cascade: true,
  })
  messages: Message[];

  @OneToMany(() => Summary, (summary) => summary.conversation, {
    cascade: true,
  })
  summaries: Summary[];
}
