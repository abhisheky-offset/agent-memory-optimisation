export const REDIS_KEYS = {
  STM_MESSAGES: (conversationId: string) => `mem:stm:${conversationId}`,
  SESSION_LOCK: (sessionId: string) => `mem:session:lock:${sessionId}`,
  SESSION_STATE: (sessionId: string) => `mem:session:state:${sessionId}`,
  WORKER_HEARTBEAT: (workerId: string) => `mem:worker:heartbeat:${workerId}`,
  IDEMPOTENCY: (key: string) => `mem:idempotency:${key}`,
  TOKEN_COUNT: (conversationId: string) => `mem:tokens:${conversationId}`,
} as const;

export const REDIS_TTL = {
  STM: 86400,           // 24 hours
  SESSION_LOCK: 30,     // 30 seconds
  SESSION_STATE: 3600,  // 1 hour
  HEARTBEAT: 15,        // 15 seconds
  IDEMPOTENCY: 86400,   // 24 hours
  TOKEN_COUNT: 600,     // 10 minutes
} as const;
