import { registerAs } from '@nestjs/config';

export const memoryConfig = registerAs('memory', () => ({
  tokenThreshold: parseInt(process.env.TOKEN_THRESHOLD ?? '4000', 10),
  tokenSafetyBuffer: parseInt(process.env.TOKEN_SAFETY_BUFFER ?? '200', 10),
  stmWindowSize: parseInt(process.env.STM_WINDOW_SIZE ?? '10', 10),
  stmTtlSeconds: parseInt(process.env.STM_TTL_SECONDS ?? '86400', 10),
}));
