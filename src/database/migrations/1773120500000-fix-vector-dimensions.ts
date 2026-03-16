import { MigrationInterface, QueryRunner } from 'typeorm';

export class FixVectorDimensions1773120500000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // Change vector column from 1536 (OpenAI) to 768 (Ollama nomic-embed-text)
    await queryRunner.query(
      `ALTER TABLE "embeddings" DROP COLUMN IF EXISTS "vector"`,
    );
    await queryRunner.query(
      `ALTER TABLE "embeddings" ADD COLUMN "vector" vector(768)`,
    );

    // Update default model name from OpenAI to Ollama
    await queryRunner.query(
      `ALTER TABLE "embeddings" ALTER COLUMN "model" SET DEFAULT 'nomic-embed-text'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "embeddings" DROP COLUMN IF EXISTS "vector"`,
    );
    await queryRunner.query(
      `ALTER TABLE "embeddings" ADD COLUMN "vector" vector(1536)`,
    );
    await queryRunner.query(
      `ALTER TABLE "embeddings" ALTER COLUMN "model" SET DEFAULT 'text-embedding-3-small'`,
    );
  }
}
