import { registerAs } from '@nestjs/config';

export const databaseConfig = registerAs('database', () => ({
  url: process.env.DATABASE_URL,
  host: process.env.POSTGRES_HOST || 'localhost',
  port: parseInt(process.env.POSTGRES_PORT ?? '5432', 10),
  user: process.env.POSTGRES_USER || 'mem_rag',
  password: process.env.POSTGRES_PASSWORD || 'mem_rag_secret',
  name: process.env.POSTGRES_DB || 'mem_rag',
}));
