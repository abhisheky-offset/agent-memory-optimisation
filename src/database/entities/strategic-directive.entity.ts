import { Entity, Column, ManyToOne, JoinColumn, Index } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { AgentSession } from './agent-session.entity';

export enum DirectiveType {
  GOAL = 'GOAL',
  PRIORITY = 'PRIORITY',
  CONSTRAINT = 'CONSTRAINT',
  OVERRIDE = 'OVERRIDE',
}

export enum DirectiveStatus {
  ACTIVE = 'ACTIVE',
  COMPLETED = 'COMPLETED',
  SUPERSEDED = 'SUPERSEDED',
  CANCELLED = 'CANCELLED',
}

@Entity('strategic_directives')
export class StrategicDirective extends BaseEntity {
  @Index()
  @Column()
  session_id: string;

  @Column({
    type: 'enum',
    enum: DirectiveType,
  })
  type: DirectiveType;

  @Column({ type: 'text' })
  content: string;

  @Column({ type: 'int', default: 0 })
  priority: number;

  @Index()
  @Column({
    type: 'enum',
    enum: DirectiveStatus,
    default: DirectiveStatus.ACTIVE,
  })
  status: DirectiveStatus;

  @Column({ type: 'varchar' })
  issued_by: string;

  @Column({ type: 'text', nullable: true })
  rationale: string | null;

  @Column({ type: 'jsonb', default: {} })
  metadata: Record<string, any>;

  @ManyToOne(() => AgentSession, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'session_id' })
  session: AgentSession;
}
