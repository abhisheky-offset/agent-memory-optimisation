import { DataSource } from 'typeorm';
import { config } from 'dotenv';

config({ path: `.env` });

export default new DataSource({
  type: 'postgres',
  host: process.env.POSTGRES_HOST || 'localhost',
  port: parseInt(process.env.POSTGRES_PORT ?? '5432', 10),
  username: process.env.POSTGRES_USER || 'mem_rag',
  password: process.env.POSTGRES_PASSWORD || 'mem_rag_secret',
  database: process.env.POSTGRES_DB || 'mem_rag',
  entities: [__dirname + '/entities/*.entity.{ts,js}'],
  migrations: [__dirname + '/migrations/*.{ts,js}'],
});
