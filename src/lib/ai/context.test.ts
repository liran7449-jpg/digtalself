import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { buildAiContext } from "./context";
import { repoFor } from "@/repositories";
import { useTempDb, dropTempDb, TEST_USER_ID } from "@/repositories/test-setup";
import { GoalLinkService } from "@/services/goal-link-service";

const U = TEST_USER_ID;
const repo = repoFor(U);

describe("AI 上下文", () => {
  let tempDir: string;

  beforeAll(async () => {
    tempDir = await useTempDb();
  });

  afterAll(() => {
    dropTempDb(tempDir);
  });

  it("包含全部历史最多 300 条，不限时间范围", async () => {
    const now = new Date();
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    await repo.moments.capture(
      { content: "E2E-今天的记录", type: "thought" },
      now,
    );
    await repo.moments.capture(
      { content: "E2E-30天前的记录", type: "thought" },
      thirtyDaysAgo,
    );

    const ctx = await buildAiContext(U);

    expect(ctx.text).toContain("E2E-今天的记录");
    expect(ctx.text).toContain("E2E-30天前的记录");
  });

  it("时刻按北京时间格式化，不依赖服务器时区", async () => {
    // UTC 04:46 = 北京时间 12:46
    const utcTime = new Date("2026-12-23T04:46:00Z");
    await repo.moments.capture(
      { content: "E2E-时区测试", type: "thought" },
      utcTime,
    );

    const ctx = await buildAiContext(U);

    expect(ctx.text).toContain("12:46");
    expect(ctx.text).not.toContain("04:46");
  });

  it("关联目标的 Moment 优先出现", async () => {
    const goal = await repo.goals.create({
      title: "E2E-测试目标",
      description: null,
      type: "personal",
      priority: 3,
      startDate: null,
      targetDate: null,
      completedDate: null,
      parentGoalId: null,
    });

    const withGoal = await repo.moments.capture(
      { content: "E2E-有目标的记录", type: "thought" },
      new Date(),
    );
    await GoalLinkService.linkToMoment(U, withGoal.id, goal.id);

    const withoutGoal = await repo.moments.capture(
      { content: "E2E-无目标的记录", type: "thought" },
      new Date(Date.now() - 1000),
    );

    const ctx = await buildAiContext(U);

    const idxWith = ctx.text.indexOf("E2E-有目标的记录");
    const idxWithout = ctx.text.indexOf("E2E-无目标的记录");
    expect(idxWith).toBeGreaterThan(-1);
    expect(idxWithout).toBeGreaterThan(-1);
    expect(idxWith).toBeLessThan(idxWithout);
  });
});
