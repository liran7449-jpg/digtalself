#!/usr/bin/env node
/**
 * 在生产库上执行 Kepon 的 migration 0008 + 0009，Kepon 从空白开始。
 *
 * 为什么不用 drizzle-kit migrate：
 * 生产库是 drizzle-kit push 推出来的，没有 drizzle.__drizzle_migrations
 * 记录表（见 baseline-mark.mjs）。直接 migrate 会从 0000 开始跑，
 * 第一条 CREATE TABLE 就报错。之前的 0006 也是手动执行的。
 *
 * 和本地执行 0009 的唯一区别：跳过 0009 里两条「把 goal 复制成 direction」
 * 的 INSERT。用户决定线上 Kepon 从空白开始，方向自己建，不把现有的
 * active goal 全部变成方向。0009 文件本身不改 —— 它已在本地执行过，
 * 规范禁止修改已执行的 migration。生产上 0008 之前没有任何 Kepon 数据，
 * 所以跳过这两条之后，表结构与完整执行 0009 完全一致，只是 directions 为空。
 *
 * 安全措施：
 * - 前置检查：只在「结构停在 0007、Kepon 表都不存在」时执行，否则拒绝
 * - 全部语句在一个事务里，任何一步失败整体回滚
 * - 提交前在同一事务里校验：新表存在、Kepon 表为空、已有表行数一条不差
 * - --dry-run：完整执行并校验，然后 ROLLBACK
 *
 * 用法：
 *   DATABASE_URL="postgresql://..." node scripts/apply-kepon-migration.mjs --dry-run
 *   DATABASE_URL="postgresql://..." node scripts/apply-kepon-migration.mjs
 */

import { readFileSync } from "node:fs";
import postgres from "postgres";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("❌ 缺少 DATABASE_URL");
  process.exit(1);
}

const DRY_RUN = process.argv.includes("--dry-run");

/** 去掉 SQL 注释后判断语句类型，注释里的文字不算。 */
function stripComments(stmt) {
  return stmt
    .split("\n")
    .filter((l) => !l.trim().startsWith("--"))
    .join("\n")
    .trim();
}

function loadStatements(file) {
  return readFileSync(file, "utf8")
    .split("--> statement-breakpoint")
    .map((s) => s.trim())
    .filter((s) => stripComments(s));
}

const m0008 = loadStatements("drizzle/0008_fluffy_charles_xavier.sql");
const m0009All = loadStatements("drizzle/0009_split_directions_from_goals.sql");
const isGoalCopy = (s) => /^INSERT INTO "directions"/.test(stripComments(s));
const m0009 = m0009All.filter((s) => !isGoalCopy(s));

const skipped = m0009All.length - m0009.length;
if (skipped !== 2) {
  console.error(`❌ 预期在 0009 里跳过 2 条复制 goal 的语句，实际 ${skipped} 条。文件可能被改过，停止。`);
  process.exit(1);
}

/** 迁移前就存在、迁移后行数必须一条不差的表。 */
const EXISTING_TABLES = [
  "users", "days", "goals", "people", "places", "topics", "media", "moments",
  "plan_items", "memories", "insights", "growth_evidences", "milestones",
  "moment_goals", "moment_people", "moment_places", "moment_topics", "moment_media",
  "ai_conversations", "ai_messages",
];
const KEPON_TABLES = ["directions", "next_steps", "changes", "change_directions", "change_moments"];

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
  console.log(`将执行：0008 共 ${m0008.length} 条，0009 共 ${m0009.length} 条（跳过 ${skipped} 条复制 goal 的语句）`);

  await sql.begin(async (tx) => {
    // 别在生产上长时间排队等锁，拿不到就失败重来
    await tx`SET LOCAL lock_timeout = '5s'`;
    await tx`SET LOCAL statement_timeout = '60s'`;

    // ---- 前置检查 ----
    for (const t of [...KEPON_TABLES, "change_goals"]) {
      if (await tableExists(tx, t)) {
        throw new Error(`表 ${t} 已存在 —— 这个库不是 0007 状态，拒绝执行`);
      }
    }
    for (const t of EXISTING_TABLES) {
      if (!(await tableExists(tx, t))) throw new Error(`缺少已有表 ${t}，拒绝执行`);
    }
    const before = await countAll(tx);
    console.log("迁移前行数：", Object.entries(before).map(([t, n]) => `${t}=${n}`).join(" "));

    // ---- 执行 ----
    for (const stmt of [...m0008, ...m0009]) await tx.unsafe(stmt);
    console.log("✓ SQL 全部执行");

    // ---- 提交前校验 ----
    const problems = [];
    for (const t of KEPON_TABLES) {
      if (!(await tableExists(tx, t))) { problems.push(`缺表 ${t}`); continue; }
      const n = (await tx.unsafe(`SELECT count(*)::int AS n FROM public."${t}"`))[0].n;
      if (n !== 0) problems.push(`${t} 应为空，实际 ${n} 行`);
    }
    if (await tableExists(tx, "change_goals")) problems.push("change_goals 应已删除");
    const leftover = await tx`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema='public' AND table_name='goals'
        AND column_name IN ('monthly_target','kepon_enabled')`;
    if (leftover.length) problems.push(`goals 残留列 ${leftover.map((r) => r.column_name).join(",")}`);
    const nextStepCol = await tx`
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='moments' AND column_name='next_step_id'`;
    if (!nextStepCol.length) problems.push("moments 缺列 next_step_id");

    const after = await countAll(tx);
    for (const t of EXISTING_TABLES) {
      if (before[t] !== after[t]) problems.push(`${t} 行数变化 ${before[t]} → ${after[t]}`);
    }

    if (problems.length) {
      throw new Error("校验失败，整体回滚：\n  - " + problems.join("\n  - "));
    }
    console.log(`✓ 校验通过：5 张 Kepon 表已建且为空；${EXISTING_TABLES.length} 张已有表行数不变`);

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
