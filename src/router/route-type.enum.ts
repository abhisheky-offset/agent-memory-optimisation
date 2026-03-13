export enum RouteType {
  /** Simple greetings, small talk, factual questions — no memory retrieval needed */
  DIRECT = 'direct',

  /** Questions that need memory/context retrieval (RAG pipeline) */
  RAG = 'rag',

  /** User asking for a summary of the conversation */
  SUMMARIZE = 'summarize',

  /** Ambiguous or unclear query that needs clarification */
  CLARIFY = 'clarify',
}

export interface RouteDecision {
  route: RouteType;
  confidence: number;
  reasoning: string;
}
