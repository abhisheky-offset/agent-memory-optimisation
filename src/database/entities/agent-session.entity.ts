import { Entity, Column, VersionColumn, OneToMany, Index } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { ToolCallLog } from './tool-call-log.entity';

export enum SessionStatus {
  PENDING = 'PENDING',
  RUNNING = 'RUNNING',
  PAUSED = 'PAUSED',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  RECOVERING = 'RECOVERING',
}

@Entity('agent_sessions')
export class AgentSession extends BaseEntity {
  @Index()
  @Column()
  agent_id: string;

  @Index()
  @Column({
    type: 'enum',
    enum: SessionStatus,
    default: SessionStatus.PENDING,
  })
  status: SessionStatus;

  @Column({ type: 'jsonb', default: [] })
  plan: any;

  @Column({ type: 'int', default: 0 })
  current_step: number;

  @Column({ type: 'jsonb', default: {} })
  state: Record<string, any>;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  worker_id: string | null;

  @VersionColumn()
  version: number;

  @Column({ type: 'text', nullable: true })
  error: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  started_at: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  completed_at: Date | null;

  @OneToMany(() => ToolCallLog, (tool_call) => tool_call.session, {
    cascade: true,
  })
  tool_calls: ToolCallLog[];
}
