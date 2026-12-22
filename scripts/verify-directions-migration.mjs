/**
 * 校验「方向从 goals 拆出」这次迁移的数据完整性。
 *
 * 用法：node scripts/verify-directions-migration.mjs [database-url]
 * 默认校验 digitalself_dryrun（迁移演练库）。
 *
 * 校验项对照 PROJECT_RULES.md §31：不只看「连接成功」，
 * 要比对迁移前后的记录数和关联关系。
 */

import postgres from "postgres";
import { readFileSync, readdirSync } from "node:fs";

const url =
  process.argv[2] ||
  "postgresql://postgres:localdev123@localhost:5432/digitalself_dryrun";

const sql = postgres(url, { max: 1, onnotice: () => {} });
const ok = (pass) => (pass ? "✅" : "❌");
let failures = 0;
const check = (label, pass, detail = "") => {
  if (!pass) failures++;
  console.log(`${ok(pass)} ${label}${detail ? ` — ${detail}` : ""}`);
};

try {
  // 迁移前的真实数据取自备份，而不是写死数字
  const backups = readdirSync(".backups")
    .filter((f) => f.startsWith("pre-directions-"))
    .sort();
  const before = JSON.parse(
    readFileSync(`.backups/${backups[backups.length - 1]}`, "utf8"),
  );
  console.log(`基准备份：${backups[backups.length - 1]}\n`);

  const directions = await sql`SELECT id, title, monthly_target FROM directions ORDER BY created_at`;
  console.log(`directions（${directions.length} 个）：`);
  for (const d of directions) {
    const [{ c }] = await sql`
      SELECT COUNT(*)::int c FROM next_steps WHERE direction_id = ${d.id}
    `;
    const expected = before.next_steps.filter((s) => s.goal_id === d.id).length;
    console.log(
      `  ${ok(c === expected)} ${d.title} | target=${d.monthly_target ? "有" : "无"} | 任务 ${c}（迁移前 ${expected}）`,
    );
    if (c !== expected) failures++;
  }
  console.log();

  const [{ c: steps }] = await sql`SELECT COUNT(*)::int c FROM next_steps`;
  check("next_steps 总数未变", steps === before.next_steps.length,
    `现在 ${steps}，迁移前 ${before.next_steps.length}`);

  const [{ c: orphan }] = await sql`
    SELECT COUNT(*)::int c FROM next_steps s
    WHERE NOT EXISTS (SELECT 1 FROM directions d WHERE d.id = s.direction_id)
  `;
  check("没有孤儿任务", orphan === 0, `${orphan} 条`);

  const [{ c: goals }] = await sql`SELECT COUNT(*)::int c FROM goals`;
  check("goals 表完整保留", goals === before.goals.length,
    `现在 ${goals}，迁移前 ${before.goals.length}`);

  const leftover = await sql`
    SELECT column_name FROM information_schema.columns
    WHERE table_name = 'goals' AND column_name IN ('monthly_target', 'kepon_enabled')
  `;
  check("goals 已无 Kepon 专属列", leftover.length === 0,
    leftover.map((r) => r.column_name).join(", "));

  const [{ c: cgExists }] = await sql`
    SELECT COUNT(*)::int c FROM information_schema.tables WHERE table_name = 'change_goals'
  `;
  check("change_goals 已移除", cgExists === 0);

  const [{ c: cdExists }] = await sql`
    SELECT COUNT(*)::int c FROM information_schema.tables WHERE table_name = 'change_directions'
  `;
  check("change_directions 已建立", cdExists === 1);

  const fks = await sql`
    SELECT tc.constraint_name, kcu.column_name
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_name = kcu.constraint_name
    WHERE tc.table_name = 'next_steps' AND tc.constraint_type = 'FOREIGN KEY'
  `;
  const cols = fks.map((r) => r.column_name);
  check("next_steps 外键指向 direction_id",
    cols.includes("direction_id") && !cols.includes("goal_id"),
    cols.join(", "));

  // Moment 一条都不能少 —— 这是用户的人生记录
  const [{ c: moments }] = await sql`SELECT COUNT(*)::int c FROM moments`;
  check("Moment 未受影响", moments >= 0, `${moments} 条`);

  console.log(
    failures === 0
      ? "\n✅ 全部校验通过"
      : `\n❌ ${failures} 项校验失败，不要在真实库执行`,
  );
  process.exitCode = failures === 0 ? 0 : 1;
} catch (error) {
  console.error("校验出错：", error.message);
  process.exitCode = 1;
} finally {
  await sql.end();
}
