import { Entity, Column, ManyToOne, JoinColumn, Index } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { AgentSession } from './agent-session.entity';

export enum AuditVerdict {
  VERIFIED = 'VERIFIED',
  REJECTED = 'REJECTED',
  NEEDS_REVISION = 'NEEDS_REVISION',
  FLAGGED = 'FLAGGED',
}

@Entity('audit_reviews')
export class AuditReview extends BaseEntity {
  @Index()
  @Column()
  session_id: string;

  @Column({ type: 'varchar', nullable: true })
  tool_call_id: string | null;

  @Column({ type: 'int', nullable: true })
  step_index: number | null;

  @Column({ type: 'text' })
  action_summary: string;

  @Column({ type: 'jsonb', default: {} })
  action_output: Record<string, any>;

  @Index()
  @Column({
    type: 'enum',
    enum: AuditVerdict,
  })
  verdict: AuditVerdict;

  @Column({ type: 'text', nullable: true })
  feedback: string | null;

  @Column({ type: 'varchar' })
  reviewer: string;

  @Column({ type: 'jsonb', default: [] })
  tags: string[];

  @ManyToOne(() => AgentSession, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'session_id' })
  session: AgentSession;
}
