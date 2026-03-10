import { Entity, Column, OneToOne, JoinColumn } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { Message } from './message.entity';

@Entity('embeddings')
export class Embedding extends BaseEntity {
  @Column({ unique: true })
  message_id: string;

  // pgvector column — managed via raw SQL for inserts/queries
  // TypeORM doesn't natively support vector type
  @Column({
    type: 'float8',
    array: true,
    select: false,
    insert: false,
    nullable: true,
  })
  vector: number[];

  @Column({ default: 'text-embedding-3-small' })
  model: string;

  @OneToOne(() => Message, (message) => message.embedding, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'message_id' })
  message: Message;
}
