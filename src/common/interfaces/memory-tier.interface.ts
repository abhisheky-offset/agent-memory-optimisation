import { IMessage } from './message.interface';

export enum MemoryTier {
  SHORT_TERM = 'short_term',
  SUMMARY = 'summary',
  VECTOR = 'vector',
}

export interface IMemoryResult {
  content: string;
  source: MemoryTier;
  token_count: number;
  relevance_score?: number;
  timestamp: Date;
  message_id?: string;
  role?: string;
  // Summary-specific fields
  intent?: string;
  decisions?: string[];
  open_tasks?: string[];
  context_notes?: string[];
}

export interface IMemoryTierProvider {
  readonly tier: MemoryTier;
  store(conversation_id: string, message: IMessage): Promise<void>;
  retrieve(
    conversation_id: string,
    query: string,
    token_budget: number,
  ): Promise<IMemoryResult[]>;
}
