import { MigrationInterface, QueryRunner } from 'typeorm';

export class FixVectorColumn1773120400000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // Drop the double precision[] column and recreate as proper pgvector type
    await queryRunner.query(
      `ALTER TABLE "embeddings" DROP COLUMN IF EXISTS "vector"`,
    );
    await queryRunner.query(
      `ALTER TABLE "embeddings" ADD COLUMN "vector" vector(1536)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "embeddings" DROP COLUMN IF EXISTS "vector"`,
    );
    await queryRunner.query(
      `ALTER TABLE "embeddings" ADD COLUMN "vector" double precision[]`,
    );
  }
}
