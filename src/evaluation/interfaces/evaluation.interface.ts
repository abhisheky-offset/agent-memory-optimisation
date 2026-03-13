/**
 * Token usage record for cost tracking.
 */
export interface TokenUsageRecord {
  conversation_id: string;
  model: string;
  stage: string;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  estimated_cost: number;
  timestamp: Date;
}

/**
 * Cost summary for a conversation or time period.
 */
export interface CostSummary {
  total_tokens: number;
  total_input_tokens: number;
  total_output_tokens: number;
  total_estimated_cost: number;
  by_model: Record<string, { tokens: number; cost: number }>;
  by_stage: Record<string, { tokens: number; cost: number }>;
  record_count: number;
}

/**
 * LLM Judge evaluation result.
 */
export interface JudgeEvaluation {
  relevance: number;
  accuracy: number;
  completeness: number;
  coherence: number;
  overall_score: number;
  reasoning: string;
  suggestions: string[];
}

/**
 * Retrieval quality metrics.
 */
export interface RetrievalMetrics {
  precision: number;
  recall: number;
  f1_score: number;
  mean_reciprocal_rank: number;
  context_relevance: number;
  details: {
    total_retrieved: number;
    relevant_retrieved: number;
    total_relevant: number;
  };
}
