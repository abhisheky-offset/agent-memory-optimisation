import { Entity, Column, ManyToOne, JoinColumn, Index } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { AgentSession } from './agent-session.entity';

@Entity('tool_call_logs')
@Index(['session_id', 'step_index'])
export class ToolCallLog extends BaseEntity {
  @Column()
  session_id: string;

  @Column({ unique: true })
  idempotency_key: string;

  @Column()
  tool_name: string;

  @Column({ type: 'jsonb' })
  input: Record<string, any>;

  @Column({ type: 'jsonb', nullable: true })
  output: Record<string, any> | null;

  @Column({ default: 'pending' })
  status: string;

  @Column({ type: 'int' })
  step_index: number;

  @Column({ type: 'timestamptz', nullable: true })
  completed_at_time: Date | null;

  @ManyToOne(() => AgentSession, (session) => session.tool_calls, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'session_id' })
  session: AgentSession;
}
