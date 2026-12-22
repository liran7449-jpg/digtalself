-- Kepon 的「方向」从 goals 表拆出来，成为独立的 directions 表
--
-- 背景：原先「方向」直接复用 goals 行（靠 kepon_enabled 标记），导致两个
-- 功能共享同一批数据 —— 在 Goals 页删一个目标，Kepon 里对应的方向和它名下
-- 所有任务一起消失，反之亦然。两者语义不同，彻底分表。
--
-- 这个 migration 手写而非 drizzle-kit 生成：自动生成的版本会直接 drop
-- next_steps.goal_id，25 个已有任务的归属会丢掉。这里要先搬数据再换外键。

-- 1. 建 directions 表
CREATE TABLE IF NOT EXISTS "directions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text DEFAULT 'me' NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"monthly_target" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint

ALTER TABLE "directions" ADD CONSTRAINT "directions_user_id_users_id_fk"
	FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "idx_directions_user" ON "directions" ("user_id", "sort_order");
--> statement-breakpoint

-- 2. 把现有的 active goal 复制成 direction，沿用同一个 id
--
-- 沿用 id 是刻意的：这样 next_steps.goal_id 的值不需要做任何映射，
-- 直接改列名就能继续指对。只迁 active 的 —— draft/abandoned 的目标
-- 本来也不会出现在 Kepon 列表里。
INSERT INTO "directions" (id, user_id, title, description, monthly_target, created_at, updated_at)
SELECT id, user_id, title, description, monthly_target, created_at, updated_at
FROM "goals"
WHERE status = 'active'
ON CONFLICT (id) DO NOTHING;
--> statement-breakpoint

-- 3. 兜底：给那些 goal 不是 active、但已经有任务的，也补一条 direction
--
-- 否则下一步加外键会失败。实测当前数据没有这种情况，但不能假设。
INSERT INTO "directions" (id, user_id, title, description, monthly_target, created_at, updated_at)
SELECT g.id, g.user_id, g.title, g.description, g.monthly_target, g.created_at, g.updated_at
FROM "goals" g
WHERE EXISTS (SELECT 1 FROM "next_steps" s WHERE s.goal_id = g.id)
ON CONFLICT (id) DO NOTHING;
--> statement-breakpoint

-- 4. next_steps: goal_id → direction_id
ALTER TABLE "next_steps" DROP CONSTRAINT IF EXISTS "next_steps_goal_id_goals_id_fk";
--> statement-breakpoint
DROP INDEX IF EXISTS "idx_next_steps_goal";
--> statement-breakpoint
ALTER TABLE "next_steps" RENAME COLUMN "goal_id" TO "direction_id";
--> statement-breakpoint
ALTER TABLE "next_steps" ADD CONSTRAINT "next_steps_direction_id_directions_id_fk"
	FOREIGN KEY ("direction_id") REFERENCES "public"."directions"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_next_steps_direction" ON "next_steps" ("direction_id");
--> statement-breakpoint

-- 5. change_goals → change_directions
CREATE TABLE IF NOT EXISTS "change_directions" (
	"change_id" text NOT NULL,
	"direction_id" text NOT NULL,
	CONSTRAINT "change_directions_change_id_direction_id_pk" PRIMARY KEY("change_id","direction_id")
);
--> statement-breakpoint

ALTER TABLE "change_directions" ADD CONSTRAINT "change_directions_change_id_changes_id_fk"
	FOREIGN KEY ("change_id") REFERENCES "public"."changes"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "change_directions" ADD CONSTRAINT "change_directions_direction_id_directions_id_fk"
	FOREIGN KEY ("direction_id") REFERENCES "public"."directions"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "idx_change_directions_change" ON "change_directions" ("change_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_change_directions_direction" ON "change_directions" ("direction_id");
--> statement-breakpoint

-- 搬已有关联（只搬 direction 确实存在的）
INSERT INTO "change_directions" (change_id, direction_id)
SELECT cg.change_id, cg.goal_id
FROM "change_goals" cg
WHERE EXISTS (SELECT 1 FROM "directions" d WHERE d.id = cg.goal_id)
ON CONFLICT DO NOTHING;
--> statement-breakpoint

DROP TABLE IF EXISTS "change_goals";
--> statement-breakpoint

-- 6. goals 表去掉 Kepon 专属字段
--
-- monthly_target 的值已在第 2 步复制进 directions，这里只是清理
-- goals 表不再需要的列。
ALTER TABLE "goals" DROP COLUMN IF EXISTS "monthly_target";
--> statement-breakpoint
ALTER TABLE "goals" DROP COLUMN IF EXISTS "kepon_enabled";
