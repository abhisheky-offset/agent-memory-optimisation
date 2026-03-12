export interface IMessage {
  id: string;
  conversation_id: string;
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  token_count: number;
  metadata?: Record<string, any>;
  created_at: Date;
}
