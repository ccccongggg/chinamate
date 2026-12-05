-- =============================================================================
-- ChinaMate 0001_init —— 初始结构（PostgreSQL 16 + pgvector）
--
-- 权威性说明：
--   * 本文件由 `drizzle-kit generate` 依据 packages/db/src/schema/*.ts 生成，
--     并**仅在顶部补上扩展声明**（extensions 不属 schema 定义，drizzle 不会生成）。
--   * 由此保证「迁移 SQL」与「Drizzle schema」永远同源，不会出现两套 DDL 漂移。
--   * 约束名/索引名与 schema 一致，后续 `pnpm db:generate` 只会产出真正的增量。
--
-- 时间约定：所有时间列为 timestamptz（UTC 存储，展示按 user_profiles.timezone 换算）；
--          纯日期列（arrival_date / anchor_date）为 date，是语义日期，不做时区换算。
-- 删除约定：用户数据用 users.deleted_at 软删；内容数据用 status，不做物理删除。
-- =============================================================================

-- 依赖扩展（必须早于建表）
CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS vector;    -- pgvector：knowledge_chunks.embedding
CREATE EXTENSION IF NOT EXISTS pg_trgm;   -- 中文/英文模糊兜底（kc_trgm_idx）
CREATE EXTENSION IF NOT EXISTS citext;    -- users.email 大小写不敏感唯一

CREATE TYPE "public"."applicability_enum" AS ENUM('applies', 'not_applies', 'needs_confirmation');--> statement-breakpoint
CREATE TYPE "public"."assistant_mode_enum" AS ENUM('free_qa', 'task_assist', 'translate');--> statement-breakpoint
CREATE TYPE "public"."confidence_enum" AS ENUM('confirmed', 'inferred', 'unknown');--> statement-breakpoint
CREATE TYPE "public"."culture_category_enum" AS ENUM('food', 'festivals', 'daily_culture', 'city_discovery', 'useful_chinese');--> statement-breakpoint
CREATE TYPE "public"."delivery_channel_enum" AS ENUM('in_app', 'web_push', 'email');--> statement-breakpoint
CREATE TYPE "public"."delivery_status_enum" AS ENUM('pending', 'sent', 'failed', 'skipped', 'revoked');--> statement-breakpoint
CREATE TYPE "public"."due_source_enum" AS ENUM('official', 'template_default', 'anchor_derived', 'dependency_derived', 'user_set');--> statement-breakpoint
CREATE TYPE "public"."field_source_enum" AS ENUM('user_input', 'system_inferred', 'imported', 'rule_derived');--> statement-breakpoint
CREATE TYPE "public"."message_role_enum" AS ENUM('user', 'assistant', 'system');--> statement-breakpoint
CREATE TYPE "public"."notification_status_enum" AS ENUM('scheduled', 'sent', 'read', 'cancelled', 'failed');--> statement-breakpoint
CREATE TYPE "public"."risk_level_enum" AS ENUM('high', 'medium', 'low');--> statement-breakpoint
CREATE TYPE "public"."rollout_policy_enum" AS ENUM('pin', 'upgrade_if_not_started');--> statement-breakpoint
CREATE TYPE "public"."task_status_enum" AS ENUM('needs_confirmation', 'to_do', 'in_progress', 'completed', 'not_applicable');--> statement-breakpoint
CREATE TYPE "public"."template_status_enum" AS ENUM('draft', 'active', 'retired');--> statement-breakpoint
CREATE TYPE "public"."user_role_enum" AS ENUM('student', 'admin', 'content_reviewer');--> statement-breakpoint
CREATE TYPE "public"."verification_enum" AS ENUM('unverified', 'pending_review', 'verified', 'stale', 'deprecated');--> statement-breakpoint
CREATE TABLE "idempotency_keys" (
	"user_id" uuid NOT NULL,
	"key" text NOT NULL,
	"endpoint" text NOT NULL,
	"request_hash" text NOT NULL,
	"response_status" integer,
	"response_body" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "idempotency_keys_user_id_key_pk" PRIMARY KEY("user_id","key")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"user_agent" text,
	"ip_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" "citext",
	"role" "user_role_enum" DEFAULT 'student' NOT NULL,
	"is_anonymous" boolean DEFAULT true NOT NULL,
	"email_verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "app_config" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"description" text,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cities" (
	"id" text PRIMARY KEY NOT NULL,
	"name_en" text NOT NULL,
	"name_zh" text NOT NULL,
	"country_code" char(2) DEFAULT 'CN' NOT NULL,
	"timezone" text DEFAULT 'Asia/Shanghai' NOT NULL,
	"is_active" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "schools" (
	"id" text PRIMARY KEY NOT NULL,
	"city_id" text,
	"name_en" text NOT NULL,
	"name_zh" text NOT NULL,
	"intl_office_url" text,
	"verification_status" "verification_enum" DEFAULT 'unverified' NOT NULL,
	"last_verified_at" timestamp with time zone,
	"is_active" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "profile_field_meta" (
	"user_id" uuid NOT NULL,
	"field_name" text NOT NULL,
	"source" "field_source_enum" NOT NULL,
	"confidence" "confidence_enum" NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"confirmed_at" timestamp with time zone,
	"raw_input" text,
	CONSTRAINT "profile_field_meta_user_id_field_name_pk" PRIMARY KEY("user_id","field_name")
);
--> statement-breakpoint
CREATE TABLE "user_notification_settings" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"push_enabled" boolean DEFAULT false NOT NULL,
	"push_opted_in_at" timestamp with time zone,
	"reminder_frequency" text DEFAULT 'normal' NOT NULL,
	"quiet_hours_start" time,
	"quiet_hours_end" time,
	"max_per_day" smallint DEFAULT 3 NOT NULL,
	"digest_enabled" boolean DEFAULT true NOT NULL,
	"paused_until" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"ui_locale" text DEFAULT 'en' NOT NULL,
	"ai_locale" text DEFAULT 'en' NOT NULL,
	"nationality_code" char(2),
	"current_country_code" char(2),
	"current_city" text,
	"target_city_id" text,
	"target_school_id" text,
	"arrival_date" date,
	"study_level" text,
	"program_type" text,
	"visa_type" text,
	"visa_status" text,
	"accommodation_status" text,
	"flight_status" text,
	"timezone" text DEFAULT 'Asia/Shanghai' NOT NULL,
	"onboarding_stage" smallint DEFAULT 0 NOT NULL,
	"onboarding_completed_at" timestamp with time zone,
	"extra" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"row_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "task_templates" (
	"task_id" text NOT NULL,
	"version" integer NOT NULL,
	"status" "template_status_enum" DEFAULT 'draft' NOT NULL,
	"rollout_policy" "rollout_policy_enum" DEFAULT 'pin' NOT NULL,
	"title_en" text NOT NULL,
	"title_zh" text NOT NULL,
	"description_en" text NOT NULL,
	"description_zh" text NOT NULL,
	"category" text NOT NULL,
	"stage" text NOT NULL,
	"base_priority" smallint NOT NULL,
	"risk_level" "risk_level_enum" NOT NULL,
	"estimated_minutes" integer,
	"trigger_conditions" jsonb NOT NULL,
	"applicability_rules" jsonb NOT NULL,
	"due_rule" jsonb NOT NULL,
	"prerequisite_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"reminder_rules" jsonb NOT NULL,
	"steps" jsonb NOT NULL,
	"materials" jsonb NOT NULL,
	"completion_criteria" jsonb NOT NULL,
	"source_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"requires_verified_source" boolean DEFAULT false NOT NULL,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"content_hash" text NOT NULL,
	"last_reviewed_at" timestamp with time zone,
	"effective_from" timestamp with time zone DEFAULT now() NOT NULL,
	"retired_at" timestamp with time zone,
	"created_by" text,
	"approved_by" text,
	CONSTRAINT "task_templates_task_id_version_pk" PRIMARY KEY("task_id","version"),
	CONSTRAINT "chk_high_risk_needs_source" CHECK ("task_templates"."risk_level" <> 'high' OR cardinality("task_templates"."source_ids") > 0),
	CONSTRAINT "chk_base_priority_range" CHECK ("task_templates"."base_priority" BETWEEN 1 AND 5)
);
--> statement-breakpoint
CREATE TABLE "plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"anchor_date" date,
	"window_days" smallint DEFAULT 30 NOT NULL,
	"engine_version" text NOT NULL,
	"input_hash" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"summary" jsonb NOT NULL,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "task_status_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_task_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"from_status" "task_status_enum",
	"to_status" "task_status_enum" NOT NULL,
	"action" text NOT NULL,
	"actor" text NOT NULL,
	"reason" text,
	"override_blocked" boolean DEFAULT false NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"plan_id" uuid,
	"task_id" text NOT NULL,
	"task_version" integer NOT NULL,
	"template_snapshot" jsonb NOT NULL,
	"status" "task_status_enum" DEFAULT 'to_do' NOT NULL,
	"applicability" "applicability_enum" NOT NULL,
	"applicability_reason" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"in_plan" boolean DEFAULT true NOT NULL,
	"origin" text DEFAULT 'template' NOT NULL,
	"stage" text,
	"due_at" timestamp with time zone,
	"due_source" "due_source_enum",
	"user_pinned_due" boolean DEFAULT false NOT NULL,
	"blocked_by" text[] DEFAULT '{}'::text[] NOT NULL,
	"priority_score" numeric(6, 3) DEFAULT '0' NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"completed_by" text,
	"not_applicable_at" timestamp with time zone,
	"not_applicable_reason" text,
	"postpone_count" smallint DEFAULT 0 NOT NULL,
	"row_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_tasks_user_task_uq" UNIQUE("user_id","task_id")
);
--> statement-breakpoint
CREATE TABLE "knowledge_chunks" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"source_id" text NOT NULL,
	"ordinal" integer NOT NULL,
	"heading_path" text[] DEFAULT '{}'::text[] NOT NULL,
	"lang" char(2) NOT NULL,
	"content" text NOT NULL,
	"token_count" integer,
	"embedding" vector(1024),
	"tsv" "tsvector" GENERATED ALWAYS AS (to_tsvector('simple', content)) STORED,
	"meta" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "knowledge_chunks_source_ordinal_uq" UNIQUE("source_id","ordinal")
);
--> statement-breakpoint
CREATE TABLE "knowledge_sources" (
	"source_id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"publisher" text NOT NULL,
	"source_url" text NOT NULL,
	"jurisdiction" text,
	"risk_level" "risk_level_enum" NOT NULL,
	"applicable_scope" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"scope_specificity" smallint DEFAULT 0 NOT NULL,
	"verification_status" "verification_enum" DEFAULT 'unverified' NOT NULL,
	"last_verified_at" timestamp with time zone,
	"verified_by" text,
	"review_due_at" timestamp with time zone,
	"raw_content" text,
	"content_hash" text,
	"lang" char(2) DEFAULT 'en' NOT NULL,
	"ingest_status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_call_logs" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" uuid,
	"kind" text NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"status" text NOT NULL,
	"latency_ms" integer,
	"input_tokens" integer,
	"output_tokens" integer,
	"error_code" text,
	"request_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"task_id" text,
	"mode" "assistant_mode_enum" NOT NULL,
	"ai_locale" text NOT NULL,
	"title" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_message_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"role" "message_role_enum" NOT NULL,
	"content" text NOT NULL,
	"structured" jsonb,
	"citations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"guardrail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"model" text,
	"prompt_tokens" integer,
	"completion_tokens" integer,
	"latency_ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_deliveries" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"notification_id" uuid NOT NULL,
	"channel" "delivery_channel_enum" NOT NULL,
	"status" "delivery_status_enum" DEFAULT 'pending' NOT NULL,
	"attempts" smallint DEFAULT 0 NOT NULL,
	"last_error" text,
	"provider_message_id" text,
	"sent_at" timestamp with time zone,
	"read_at" timestamp with time zone,
	CONSTRAINT "notification_deliveries_notification_channel_uq" UNIQUE("notification_id","channel")
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"user_task_id" uuid,
	"type" text NOT NULL,
	"category" text NOT NULL,
	"priority" text DEFAULT 'normal' NOT NULL,
	"title_en" text NOT NULL,
	"title_zh" text NOT NULL,
	"body_en" text NOT NULL,
	"body_zh" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"scheduled_at" timestamp with time zone NOT NULL,
	"status" "notification_status_enum" DEFAULT 'scheduled' NOT NULL,
	"sent_at" timestamp with time zone,
	"read_at" timestamp with time zone,
	"cancelled_reason" text,
	"digest_group_key" text,
	"is_digest" boolean DEFAULT false NOT NULL,
	"dedupe_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"user_agent" text,
	"browser" text,
	"failure_count" smallint DEFAULT 0 NOT NULL,
	"last_success_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_subscriptions_user_endpoint_uq" UNIQUE("user_id","endpoint")
);
--> statement-breakpoint
CREATE TABLE "culture_articles" (
	"id" text PRIMARY KEY NOT NULL,
	"category" "culture_category_enum" NOT NULL,
	"scope" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"title_en" text NOT NULL,
	"title_zh" text NOT NULL,
	"summary_en" text NOT NULL,
	"summary_zh" text NOT NULL,
	"body_md_en" text NOT NULL,
	"body_md_zh" text NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"related_task_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"source_url" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"published_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schools" ADD CONSTRAINT "schools_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profile_field_meta" ADD CONSTRAINT "profile_field_meta_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_notification_settings" ADD CONSTRAINT "user_notification_settings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_target_city_id_cities_id_fk" FOREIGN KEY ("target_city_id") REFERENCES "public"."cities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_target_school_id_schools_id_fk" FOREIGN KEY ("target_school_id") REFERENCES "public"."schools"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plans" ADD CONSTRAINT "plans_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_status_events" ADD CONSTRAINT "task_status_events_user_task_id_user_tasks_id_fk" FOREIGN KEY ("user_task_id") REFERENCES "public"."user_tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_tasks" ADD CONSTRAINT "user_tasks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_tasks" ADD CONSTRAINT "user_tasks_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "knowledge_chunks" ADD CONSTRAINT "knowledge_chunks_source_id_knowledge_sources_source_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."knowledge_sources"("source_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_notification_id_notifications_id_fk" FOREIGN KEY ("notification_id") REFERENCES "public"."notifications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_task_id_user_tasks_id_fk" FOREIGN KEY ("user_task_id") REFERENCES "public"."user_tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_expiry_idx" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "schools_city_idx" ON "schools" USING btree ("city_id");--> statement-breakpoint
CREATE INDEX "profiles_arrival_idx" ON "user_profiles" USING btree ("arrival_date");--> statement-breakpoint
CREATE UNIQUE INDEX "task_templates_one_active" ON "task_templates" USING btree ("task_id") WHERE status = 'active';--> statement-breakpoint
CREATE INDEX "task_templates_status_idx" ON "task_templates" USING btree ("status","effective_from");--> statement-breakpoint
CREATE INDEX "plans_user_idx" ON "plans" USING btree ("user_id","generated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "plans_one_active" ON "plans" USING btree ("user_id") WHERE status = 'active';--> statement-breakpoint
CREATE INDEX "task_events_task_idx" ON "task_status_events" USING btree ("user_task_id","created_at");--> statement-breakpoint
CREATE INDEX "task_events_user_idx" ON "task_status_events" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "user_tasks_list_idx" ON "user_tasks" USING btree ("user_id","in_plan","status","priority_score" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "user_tasks_due_idx" ON "user_tasks" USING btree ("user_id","due_at") WHERE due_at IS NOT NULL;--> statement-breakpoint
CREATE INDEX "user_tasks_plan_idx" ON "user_tasks" USING btree ("plan_id");--> statement-breakpoint
CREATE INDEX "kc_embedding_idx" ON "knowledge_chunks" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
CREATE INDEX "kc_tsv_idx" ON "knowledge_chunks" USING gin ("tsv");--> statement-breakpoint
CREATE INDEX "kc_trgm_idx" ON "knowledge_chunks" USING gin ("content" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "ks_scope_gin" ON "knowledge_sources" USING gin ("applicable_scope" jsonb_path_ops);--> statement-breakpoint
CREATE INDEX "ks_verif_idx" ON "knowledge_sources" USING btree ("verification_status","risk_level");--> statement-breakpoint
CREATE INDEX "ai_logs_day_idx" ON "ai_call_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "conv_user_idx" ON "conversations" USING btree ("user_id","last_message_at");--> statement-breakpoint
CREATE INDEX "messages_conv_idx" ON "messages" USING btree ("conversation_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_dedupe" ON "notifications" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "notifications_inbox_idx" ON "notifications" USING btree ("user_id","status","scheduled_at");--> statement-breakpoint
CREATE INDEX "notifications_due_idx" ON "notifications" USING btree ("scheduled_at") WHERE status = 'scheduled';--> statement-breakpoint
CREATE INDEX "notifications_task_idx" ON "notifications" USING btree ("user_task_id") WHERE status = 'scheduled';--> statement-breakpoint
CREATE INDEX "push_subs_user_idx" ON "push_subscriptions" USING btree ("user_id") WHERE revoked_at IS NULL;--> statement-breakpoint
CREATE INDEX "culture_cat_idx" ON "culture_articles" USING btree ("category","status");