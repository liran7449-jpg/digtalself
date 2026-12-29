#!/usr/bin/env node
/**
 * 在生产库上执行 migration 0010：新建 events 表（行为埋点）。
 *
 * 为什么不用 drizzle-kit migrate：生产库没有 drizzle.__drizzle_migrations
 * 记录表（见 docs/AGENT_HANDBOOK.md §3.4），只能用脚本手动执行。
 *
 * 只新增一张表 + 一个外键 + 两个索引，不改动任何已有表。
 *
 * 安全措施：
 * - 前置检查：events 不存在、已有 25 张表都在，否则拒绝
 * - 单事务；lock_timeout 5s、statement_timeout 60s
 * - 提交前校验：events 已建且为空、外键和索引存在、已有表行数一条不差
 * - --dry-run：完整执行并校验，然后 ROLLBACK
 *
 * 用法：
 *   DATABASE_URL="postgresql://..." node scripts/apply-events-migration.mjs --dry-run
 *   DATABASE_URL="postgresql://..." node scripts/apply-events-migration.mjs
 */

import { readFileSync } from "node:fs";
import postgres from "postgres";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("❌ 缺少 DATABASE_URL");
  process.exit(1);
}

const DRY_RUN = process.argv.includes("--dry-run");

function stripComments(stmt) {
  return stmt
    .split("\n")
    .filter((l) => !l.trim().startsWith("--"))
    .join("\n")
    .trim();
}

const statements = readFileSync("drizzle/0010_add_events.sql", "utf8")
  .split("--> statement-breakpoint")
  .map((s) => s.trim())
  .filter((s) => stripComments(s));

if (statements.length !== 4) {
  console.error(`❌ 预期 0010 有 4 条语句，实际 ${statements.length} 条。文件可能被改过，停止。`);
  process.exit(1);
}

/** 迁移前就存在、迁移后行数必须一条不差的表 */
const EXISTING_TABLES = [
  "users", "days", "goals", "people", "places", "topics", "media", "moments",
  "plan_items", "memories", "insights", "growth_evidences", "milestones",
  "moment_goals", "moment_people", "moment_places", "moment_topics", "moment_media",
  "ai_conversations", "ai_messages",
  "directions", "next_steps", "changes", "change_directions", "change_moments",
];

const host = new URL(DATABASE_URL).hostname;
const sql = postgres(DATABASE_URL, {
  max: 1,
  ssl: host === "localhost" ? false : "require",
  onnotice: () => {},
});

const tableExists = async (tx, t) =>
  (await tx`SELECT to_regclass(${"public." + t}) IS NOT NULL AS ok`)[0].ok;

async function countAll(tx) {
  const out = {};
  for (const t of EXISTING_TABLES) {
    out[t] = (await tx.unsafe(`SELECT count(*)::int AS n FROM public."${t}"`))[0].n;
  }
  return out;
}

class DryRunRollback extends Error {}

try {
  console.log(`目标：${host}${DRY_RUN ? "（dry-run，最后回滚）" : ""}`);
  console.log(`将执行：0010_add_events 共 ${statements.length} 条`);

  await sql.begin(async (tx) => {
    await tx`SET LOCAL lock_timeout = '5s'`;
    await tx`SET LOCAL statement_timeout = '60s'`;

    // ---- 前置检查 ----
    if (await tableExists(tx, "events")) {
      throw new Error("表 events 已存在 —— 这个库已经迁过，拒绝执行");
    }
    for (const t of EXISTING_TABLES) {
      if (!(await tableExists(tx, t))) throw new Error(`缺少已有表 ${t}，拒绝执行`);
    }
    const before = await countAll(tx);
    console.log("迁移前行数：", Object.entries(before).map(([t, n]) => `${t}=${n}`).join(" "));

    // ---- 执行 ----
    for (const stmt of statements) await tx.unsafe(stmt);
    console.log("✓ SQL 全部执行");

    // ---- 提交前校验 ----
    const problems = [];
    if (!(await tableExists(tx, "events"))) problems.push("缺表 events");
    else {
      const n = (await tx`SELECT count(*)::int AS n FROM public.events`)[0].n;
      if (n !== 0) problems.push(`events 应为空，实际 ${n} 行`);
    }
    const fk = await tx`
      SELECT 1 FROM information_schema.table_constraints
      WHERE table_schema='public' AND table_name='events'
        AND constraint_name='events_user_id_users_id_fk' AND constraint_type='FOREIGN KEY'`;
    if (!fk.length) problems.push("缺外键 events_user_id_users_id_fk");
    const idx = await tx`
      SELECT indexname FROM pg_indexes
      WHERE schemaname='public' AND tablename='events'
        AND indexname IN ('idx_events_user_time','idx_events_name_time')`;
    if (idx.length !== 2) problems.push(`索引应有 2 个，实际 ${idx.length} 个`);

    const after = await countAll(tx);
    for (const t of EXISTING_TABLES) {
      if (before[t] !== after[t]) problems.push(`${t} 行数变化 ${before[t]} → ${after[t]}`);
    }

    if (problems.length) {
      throw new Error("校验失败，整体回滚：\n  - " + problems.join("\n  - "));
    }
    console.log(`✓ 校验通过：events 已建且为空，外键和 2 个索引都在；${EXISTING_TABLES.length} 张已有表行数不变`);

    if (DRY_RUN) throw new DryRunRollback();
  });

  console.log("✅ 已提交。");
} catch (e) {
  if (e instanceof DryRunRollback) {
    console.log("✅ dry-run 通过，已回滚，数据库未改动。");
  } else {
    console.error("❌", e.message);
    process.exitCode = 1;
  }
} finally {
  await sql.end();
}
