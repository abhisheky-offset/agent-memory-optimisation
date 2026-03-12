import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialMigration1773120378114 implements MigrationInterface {
  name = 'InitialMigration1773120378114';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."agent_sessions_status_enum" AS ENUM('PENDING', 'RUNNING', 'PAUSED', 'COMPLETED', 'FAILED', 'RECOVERING')`,
    );
    await queryRunner.query(
      `CREATE TABLE "agent_sessions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT ('now'::text)::timestamp(6) with time zone, "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT ('now'::text)::timestamp(6) with time zone, "deleted_at" TIMESTAMP WITH TIME ZONE, "created_at_ip" character varying, "updated_at_ip" character varying, "deleted_at_ip" character varying, "agent_id" character varying NOT NULL, "status" "public"."agent_sessions_status_enum" NOT NULL DEFAULT 'PENDING', "plan" jsonb NOT NULL DEFAULT '[]', "current_step" integer NOT NULL DEFAULT '0', "state" jsonb NOT NULL DEFAULT '{}', "worker_id" character varying, "version" integer NOT NULL, "error" text, "started_at" TIMESTAMP WITH TIME ZONE, "completed_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_56f9e856ca24a6064c903044605" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_e17460dd4ac97818d81ace3fef" ON "agent_sessions" ("agent_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_8106d315b861f4480f97aa4792" ON "agent_sessions" ("status") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_ab7363b222864ae1d63d02a96d" ON "agent_sessions" ("worker_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "tool_call_logs" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT ('now'::text)::timestamp(6) with time zone, "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT ('now'::text)::timestamp(6) with time zone, "deleted_at" TIMESTAMP WITH TIME ZONE, "created_at_ip" character varying, "updated_at_ip" character varying, "deleted_at_ip" character varying, "session_id" uuid NOT NULL, "idempotency_key" character varying NOT NULL, "tool_name" character varying NOT NULL, "input" jsonb NOT NULL, "output" jsonb, "status" character varying NOT NULL DEFAULT 'pending', "step_index" integer NOT NULL, "completed_at_time" TIMESTAMP WITH TIME ZONE, CONSTRAINT "UQ_bbeeb70d970d232f42ee1cca2ca" UNIQUE ("idempotency_key"), CONSTRAINT "PK_bc40b685c4ed8d061b30c61335b" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_24ad0d2ba5e34db63a5f4cdacc" ON "tool_call_logs" ("session_id", "step_index") `,
    );
    await queryRunner.query(
      `CREATE TABLE "summaries" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT ('now'::text)::timestamp(6) with time zone, "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT ('now'::text)::timestamp(6) with time zone, "deleted_at" TIMESTAMP WITH TIME ZONE, "created_at_ip" character varying, "updated_at_ip" character varying, "deleted_at_ip" character varying, "conversation_id" uuid NOT NULL, "intent" text NOT NULL, "decisions" jsonb NOT NULL DEFAULT '[]', "open_tasks" jsonb NOT NULL DEFAULT '[]', "context_notes" jsonb NOT NULL DEFAULT '[]', "content" text NOT NULL, "token_count" integer NOT NULL, "from_message_id" uuid, "to_message_id" uuid, CONSTRAINT "PK_448e2a87db98ce2a6ee8946f392" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_cc8a04377f14ab8ea95b94163f" ON "summaries" ("conversation_id", "created_at") `,
    );
    await queryRunner.query(
      `CREATE TABLE "conversations" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT ('now'::text)::timestamp(6) with time zone, "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT ('now'::text)::timestamp(6) with time zone, "deleted_at" TIMESTAMP WITH TIME ZONE, "created_at_ip" character varying, "updated_at_ip" character varying, "deleted_at_ip" character varying, "agent_id" character varying NOT NULL, "metadata" jsonb, CONSTRAINT "PK_ee34f4f7ced4ec8681f26bf04ef" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_9f32ead8384a1a92e073a7c006" ON "conversations" ("agent_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "embeddings" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT ('now'::text)::timestamp(6) with time zone, "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT ('now'::text)::timestamp(6) with time zone, "deleted_at" TIMESTAMP WITH TIME ZONE, "created_at_ip" character varying, "updated_at_ip" character varying, "deleted_at_ip" character varying, "message_id" uuid NOT NULL, "vector" double precision array, "model" character varying NOT NULL DEFAULT 'text-embedding-3-small', CONSTRAINT "UQ_062bd2c0c6899f579ff5836b72c" UNIQUE ("message_id"), CONSTRAINT "REL_062bd2c0c6899f579ff5836b72" UNIQUE ("message_id"), CONSTRAINT "PK_19b6b451e1ef345884caca1f544" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."messages_role_enum" AS ENUM('system', 'user', 'assistant', 'tool')`,
    );
    await queryRunner.query(
      `CREATE TABLE "messages" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT ('now'::text)::timestamp(6) with time zone, "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT ('now'::text)::timestamp(6) with time zone, "deleted_at" TIMESTAMP WITH TIME ZONE, "created_at_ip" character varying, "updated_at_ip" character varying, "deleted_at_ip" character varying, "conversation_id" uuid NOT NULL, "role" "public"."messages_role_enum" NOT NULL, "content" text NOT NULL, "token_count" integer NOT NULL, "metadata" jsonb, CONSTRAINT "PK_18325f38ae6de43878487eff986" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_8584a1974e1ca95f4861d975ff" ON "messages" ("conversation_id", "created_at") `,
    );
    await queryRunner.query(
      `ALTER TABLE "tool_call_logs" ADD CONSTRAINT "FK_fd45ba4dec69622f4feba192ebc" FOREIGN KEY ("session_id") REFERENCES "agent_sessions"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "summaries" ADD CONSTRAINT "FK_75b9062fb4c57afa15dc058fc3a" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "embeddings" ADD CONSTRAINT "FK_062bd2c0c6899f579ff5836b72c" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "messages" ADD CONSTRAINT "FK_3bc55a7c3f9ed54b520bb5cfe23" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "messages" DROP CONSTRAINT "FK_3bc55a7c3f9ed54b520bb5cfe23"`,
    );
    await queryRunner.query(
      `ALTER TABLE "embeddings" DROP CONSTRAINT "FK_062bd2c0c6899f579ff5836b72c"`,
    );
    await queryRunner.query(
      `ALTER TABLE "summaries" DROP CONSTRAINT "FK_75b9062fb4c57afa15dc058fc3a"`,
    );
    await queryRunner.query(
      `ALTER TABLE "tool_call_logs" DROP CONSTRAINT "FK_fd45ba4dec69622f4feba192ebc"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_8584a1974e1ca95f4861d975ff"`,
    );
    await queryRunner.query(`DROP TABLE "messages"`);
    await queryRunner.query(`DROP TYPE "public"."messages_role_enum"`);
    await queryRunner.query(`DROP TABLE "embeddings"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_9f32ead8384a1a92e073a7c006"`,
    );
    await queryRunner.query(`DROP TABLE "conversations"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_cc8a04377f14ab8ea95b94163f"`,
    );
    await queryRunner.query(`DROP TABLE "summaries"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_24ad0d2ba5e34db63a5f4cdacc"`,
    );
    await queryRunner.query(`DROP TABLE "tool_call_logs"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_ab7363b222864ae1d63d02a96d"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_8106d315b861f4480f97aa4792"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_e17460dd4ac97818d81ace3fef"`,
    );
    await queryRunner.query(`DROP TABLE "agent_sessions"`);
    await queryRunner.query(`DROP TYPE "public"."agent_sessions_status_enum"`);
  }
}
