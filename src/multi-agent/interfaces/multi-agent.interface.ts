export enum ExecutionStrategy {
  PARALLEL = 'PARALLEL',
  SEQUENTIAL = 'SEQUENTIAL',
  PIPELINE = 'PIPELINE',
}

export enum OrchestrationStatus {
  PENDING = 'PENDING',
  RUNNING = 'RUNNING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  PARTIAL = 'PARTIAL',
}

export interface AgentRole {
  agent_id: string;
  role: string;
  model?: string;
  capabilities?: string[];
  description?: string;
}

export interface SubTask {
  id: string;
  session_id?: string;
  agent_id: string;
  goal: string;
  dependencies: string[];
  status: 'pending' | 'running' | 'completed' | 'failed';
  result?: any;
  error?: string;
}

export interface OrchestrationPlan {
  id: string;
  parent_session_id: string;
  strategy: ExecutionStrategy;
  goal: string;
  sub_tasks: SubTask[];
  status: OrchestrationStatus;
  created_at: Date;
  completed_at?: Date;
}

export interface AgentMessage {
  id: string;
  from_agent: string;
  to_agent: string;
  type: 'request' | 'response' | 'broadcast' | 'event';
  channel: string;
  payload: any;
  timestamp: Date;
  correlation_id?: string;
}

export interface DelegationRequest {
  from_session_id: string;
  from_agent_id: string;
  to_agent_id: string;
  task: string;
  context: Record<string, any>;
  priority?: number;
  timeout_ms?: number;
}

export interface DelegationResult {
  delegation_id: string;
  child_session_id: string;
  status: 'completed' | 'failed' | 'timeout';
  result?: any;
  error?: string;
  duration_ms: number;
}
