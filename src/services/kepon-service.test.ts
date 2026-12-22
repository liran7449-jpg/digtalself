/**
 * Kepon 集成测试：Service → Repository → PostgreSQL
 *
 * 跑在 digitalself_test 临时库上（test-setup 的守卫会硬校验隔离）。
 * 验证真实落盘，而不是 mock。
 */

import { describe, it, expect, beforeAll, afterAll, vi, afterEach } from "vitest";
import { KeponService } from "./kepon-service";
import { repoFor } from "@/repositories";
import { useTempDb, dropTempDb, TEST_USER_ID } from "@/repositories/test-setup";

const U = TEST_USER_ID;
const repo = repoFor(U);
const kepon = new KeponService(repo, U);

/** 固定「今天」，让历史/当前月份的判断可预期。 */
const NOW = new Date("2026-10-21T10:00:00");
const CUR = "2026-10";
const PAST = "2026-09";
const FUTURE = "2026-11";

/**
 * 只伪造「读时钟」的 API，不伪造 setTimeout / setInterval / nextTick。
 *
 * 默认的 useFakeTimers() 会把定时器一起接管，而 postgres 驱动的网络 I/O
 * 依赖真实定时器 —— 一接管，每个查询都挂死，整个文件 16 个用例全部
 * "Test timed out in 5000ms"。这里只需要让 isHistoryMonth 之类的判断
 * 看到固定的「今天」。
 *
 * 另一个坑：fake timers 已激活时再调用 useFakeTimers()，传入的 now 会被
 * 忽略（时钟留在旧值）。要在同一个用例里推进「今天」，必须用
 * setSystemTime —— 否则 9 月永远不会变成历史月份，守卫测试会假通过。
 */
function setToday(when: Date) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(when);
}

function freezeNow() {
  setToday(NOW);
}

/** 建一个方向。独立于 goals 表，没有状态机。 */
async function makeDirection(title: string, monthlyTarget?: string) {
  return kepon.createDirection({ title, monthlyTarget: monthlyTarget ?? null });
}

describe("Kepon Service 集成", () => {
  let tempDir: string;

  beforeAll(async () => {
    tempDir = await useTempDb();
  });

  afterAll(() => {
    dropTempDb(tempDir);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("NextStep CRUD", () => {
    it("创建任务后能按月、按周查回来", async () => {
      freezeNow();
      const direction = await makeDirection("阅读提升");

      const step = await kepon.createStep({
        directionId: direction.id,
        title: "周一晚8:00-8:30 读《深度工作》第3章",
        estimatedTime: "30分钟",
        month: CUR,
        weekNumber: 3,
        scheduledDate: "2026-10-19",
        createdBy: "user",
      });

      expect(step.id).toBeTruthy();
      expect(step.done).toBe(false);
      expect(step.createdBy).toBe("user");

      const byMonth = await kepon.getMonthSteps(CUR);
      expect(byMonth.some((s) => s.id === step.id)).toBe(true);

      const byWeek = await kepon.getWeekSteps(CUR, 3);
      expect(byWeek.some((s) => s.id === step.id)).toBe(true);

      // 别的周查不到
      const otherWeek = await kepon.getWeekSteps(CUR, 1);
      expect(otherWeek.some((s) => s.id === step.id)).toBe(false);
    });

    it("toggle 来回切换 done，并写入/清空 completedAt", async () => {
      freezeNow();
      const direction = await makeDirection("运动健康");
      const step = await kepon.createStep({
        directionId: direction.id,
        title: "周三晚7:00 跑步5公里",
        estimatedTime: "1小时",
        month: CUR,
        weekNumber: 3,
        scheduledDate: "2026-10-21",
        createdBy: "user",
      });

      const done = await kepon.toggleStep(step.id);
      expect(done.done).toBe(true);
      expect(done.completedAt).toBeInstanceOf(Date);

      const undone = await kepon.toggleStep(step.id);
      expect(undone.done).toBe(false);
      expect(undone.completedAt).toBeNull();
    });

    it("更新标题后持久化", async () => {
      freezeNow();
      const direction = await makeDirection("副业项目");
      const step = await kepon.createStep({
        directionId: direction.id,
        title: "原标题",
        estimatedTime: "1小时",
        month: CUR,
        weekNumber: 3,
        scheduledDate: "2026-10-20",
        createdBy: "user",
      });

      await kepon.updateStep(step.id, { title: "新标题" });

      const reloaded = await repo.nextSteps.find(step.id);
      expect(reloaded?.title).toBe("新标题");
    });

    it("删除后查不到", async () => {
      freezeNow();
      const direction = await makeDirection("作息优化");
      const step = await kepon.createStep({
        directionId: direction.id,
        title: "11点前睡觉",
        estimatedTime: "—",
        month: CUR,
        weekNumber: 3,
        scheduledDate: "2026-10-22",
        createdBy: "user",
      });

      await kepon.deleteStep(step.id);
      expect(await repo.nextSteps.find(step.id)).toBeNull();
    });

    it("批量创建（AI 拆解路径）标记为 ai 生成", async () => {
      freezeNow();
      const direction = await makeDirection("写作练习", "本月写4篇文章");

      const created = await kepon.createSteps([
        {
          directionId: direction.id,
          title: "周六上午写第1篇",
          estimatedTime: "2小时",
          month: CUR,
          weekNumber: 3,
          scheduledDate: "2026-10-24",
        },
        {
          directionId: direction.id,
          title: "周日上午写第2篇",
          estimatedTime: "2小时",
          month: CUR,
          weekNumber: 3,
          scheduledDate: "2026-10-25",
        },
      ]);

      expect(created).toHaveLength(2);
      expect(created.every((s) => s.createdBy === "ai")).toBe(true);
    });
  });

  describe("历史月份保护（§14/§15 不擅自改用户记录）", () => {
    it("不能在历史月份创建任务", async () => {
      freezeNow();
      const direction = await makeDirection("历史测试A");

      await expect(
        kepon.createStep({
          directionId: direction.id,
          title: "补一条上个月的",
          estimatedTime: "30分钟",
          month: PAST,
          weekNumber: 1,
          scheduledDate: "2026-09-07",
          createdBy: "user",
        }),
      ).rejects.toThrow(/历史月份/);
    });

    it("不能修改、不能删除历史月份的任务，但可以补记完成", async () => {
      // 先在「9月还是当前月」时建一条，再把时间推进到10月
      setToday(new Date("2026-09-10T10:00:00"));
      const direction = await makeDirection("历史测试B");
      const step = await kepon.createStep({
        directionId: direction.id,
        title: "九月的任务",
        estimatedTime: "30分钟",
        month: PAST,
        weekNumber: 2,
        scheduledDate: "2026-09-08",
        createdBy: "user",
      });

      // 时间来到 10 月，9 月变成历史
      setToday(NOW);

      await expect(
        kepon.updateStep(step.id, { title: "试图改历史" }),
      ).rejects.toThrow(/历史月份/);

      await expect(kepon.deleteStep(step.id)).rejects.toThrow(/历史月份/);

      // 补记完成是允许的
      const done = await kepon.toggleStep(step.id);
      expect(done.done).toBe(true);

      // 原文没被改动
      expect(done.title).toBe("九月的任务");
    });

    it("未来月份可以正常创建", async () => {
      freezeNow();
      const direction = await makeDirection("未来测试");

      const step = await kepon.createStep({
        directionId: direction.id,
        title: "十一月的计划",
        estimatedTime: "1小时",
        month: FUTURE,
        weekNumber: 1,
        scheduledDate: "2026-11-02",
        createdBy: "user",
      });

      expect(step.month).toBe(FUTURE);
    });
  });

  describe("方向视图与进度", () => {
    it("进度只统计当前月份的任务", async () => {
      freezeNow();
      const direction = await makeDirection("进度测试", "本月目标X");

      // 当前月 3 条，完成 1 条
      const s1 = await kepon.createStep({
        directionId: direction.id, title: "本月1", estimatedTime: "30分钟",
        month: CUR, weekNumber: 3, scheduledDate: "2026-10-19", createdBy: "user",
      });
      await kepon.createStep({
        directionId: direction.id, title: "本月2", estimatedTime: "30分钟",
        month: CUR, weekNumber: 3, scheduledDate: "2026-10-20", createdBy: "user",
      });
      await kepon.createStep({
        directionId: direction.id, title: "本月3", estimatedTime: "30分钟",
        month: CUR, weekNumber: 4, scheduledDate: "2026-10-26", createdBy: "user",
      });
      // 未来月 1 条，不该计入
      await kepon.createStep({
        directionId: direction.id, title: "下月1", estimatedTime: "30分钟",
        month: FUTURE, weekNumber: 1, scheduledDate: "2026-11-02", createdBy: "user",
      });

      await kepon.toggleStep(s1.id);

      const directions = await kepon.getDirections();
      const found = directions.find((d) => d.id === direction.id);

      expect(found).toBeDefined();
      expect(found!.progress.total).toBe(3);
      expect(found!.progress.completed).toBe(1);
      expect(found!.monthlyTarget).toBe("本月目标X");
    });

    it("updateMonthlyTarget 写入后能读回，传 null 可清空", async () => {
      freezeNow();
      const direction = await makeDirection("目标编辑测试");

      await kepon.updateMonthlyTarget(direction.id, "本月读完3本书");
      expect((await repo.directions.find(direction.id))?.monthlyTarget).toBe("本月读完3本书");

      await kepon.updateMonthlyTarget(direction.id, null);
      expect((await repo.directions.find(direction.id))?.monthlyTarget).toBeNull();
    });

    it("getMonthStepsWithDirection 带出方向名", async () => {
      freezeNow();
      const direction = await makeDirection("带标题测试");
      await kepon.createStep({
        directionId: direction.id, title: "某任务", estimatedTime: "30分钟",
        month: CUR, weekNumber: 3, scheduledDate: "2026-10-19", createdBy: "user",
      });

      const steps = await kepon.getMonthStepsWithDirection(CUR);
      const mine = steps.find((s) => s.directionId === direction.id);
      expect(mine?.directionTitle).toBe("带标题测试");
    });
  });

  describe("Change 记录与关联", () => {
    it("创建 Change 并关联方向，能查回关联", async () => {
      freezeNow();
      const direction = await makeDirection("改变关联测试");

      const change = await kepon.createChange({
        title: "读完了《深度工作》",
        description: "坚持了两周",
        month: CUR,
        date: "2026-10-15",
        directionIds: [direction.id],
      });

      const withStats = await kepon.getMonthChangesWithStats(CUR);
      const found = withStats.find((c) => c.id === change.id);

      expect(found).toBeDefined();
      expect(found!.directionCount).toBe(1);
      expect(found!.directions?.[0].title).toBe("改变关联测试");
    });

    it("Change 可关联 Moment（不动 Moment 本身）", async () => {
      freezeNow();
      const moment = await repo.moments.capture({
        content: "今晚读完第3章",
        type: "thought",
      });

      const change = await kepon.createChange({
        title: "阅读有进展",
        description: null,
        month: CUR,
        date: "2026-10-16",
        momentIds: [moment.id],
      });

      const withStats = await kepon.getMonthChangesWithStats(CUR);
      const found = withStats.find((c) => c.id === change.id);
      expect(found!.momentCount).toBe(1);

      // Moment 原文未被修改
      const reloaded = await repo.moments.find(moment.id);
      expect(reloaded?.content).toBe("今晚读完第3章");
    });

    it("删除 Change 不会删除关联的 Moment", async () => {
      freezeNow();
      const moment = await repo.moments.capture({
        content: "重要的生活记录",
        type: "thought",
      });
      const change = await kepon.createChange({
        title: "待删除的改变",
        description: null,
        month: CUR,
        date: "2026-10-17",
        momentIds: [moment.id],
      });

      await kepon.deleteChange(change.id);

      // Change 没了，Moment 必须还在 —— 用户的人生记录不能被连带删除
      expect(await repo.changes.find(change.id)).toBeNull();
      const survivor = await repo.moments.find(moment.id);
      expect(survivor).not.toBeNull();
      expect(survivor?.content).toBe("重要的生活记录");
    });
  });

  describe("删除方向的连带影响", () => {
    it("删除方向会级联删除它的 NextStep，但不碰 Moment", async () => {
      freezeNow();
      const direction = await makeDirection("待删除方向");
      const step = await kepon.createStep({
        directionId: direction.id, title: "附属任务", estimatedTime: "30分钟",
        month: CUR, weekNumber: 3, scheduledDate: "2026-10-19", createdBy: "user",
      });
      const moment = await repo.moments.capture({
        content: "和这个方向相关的记录",
        type: "thought",
      });

      await repo.directions.remove(direction.id);

      expect(await repo.nextSteps.find(step.id)).toBeNull();
      expect(await repo.moments.find(moment.id)).not.toBeNull();
    });
  });

  /**
   * 这组测试锁住一个曾经的真 bug：
   * 「方向」原先直接复用 goals 行，于是在 Goals 页删一个目标，
   * Kepon 里对应方向和它名下所有任务一起消失，反之亦然。
   * 现在两者是独立的表，必须互不影响。
   */
  describe("方向与 Goal 相互独立", () => {
    it("删除 Goal 不影响同名方向及其任务", async () => {
      freezeNow();

      const direction = await makeDirection("独立性测试", "本月目标");
      const step = await kepon.createStep({
        directionId: direction.id, title: "方向的任务", estimatedTime: "30分钟",
        month: CUR, weekNumber: 3, scheduledDate: "2026-10-19", createdBy: "user",
      });

      // 另外建一个同名的 Goal（Goals 页的东西）
      const goal = await repo.goals.create({
        title: "独立性测试",
        description: null,
        type: "personal",
        priority: 3,
        startDate: null,
        targetDate: null,
        completedDate: null,
        parentGoalId: null,
      });

      await repo.goals.remove(goal.id);

      // 方向和任务都还在
      expect(await repo.directions.find(direction.id)).not.toBeNull();
      expect(await repo.nextSteps.find(step.id)).not.toBeNull();
    });

    it("删除方向不影响 Goal", async () => {
      freezeNow();

      const goal = await repo.goals.create({
        title: "反向独立性测试",
        description: null,
        type: "personal",
        priority: 3,
        startDate: null,
        targetDate: null,
        completedDate: null,
        parentGoalId: null,
      });
      const direction = await makeDirection("反向独立性测试");

      await kepon.deleteDirection(direction.id);

      // Goal 还在
      expect(await repo.goals.find(goal.id)).not.toBeNull();
      expect(await repo.directions.find(direction.id)).toBeNull();
    });
  });

  describe("方向排序", () => {
    it("新建的方向排在列表最前面", async () => {
      freezeNow();

      // 先清掉之前用例留下的方向，避免干扰顺序断言
      for (const d of await repo.directions.list()) {
        await repo.directions.remove(d.id);
      }

      await makeDirection("第一个建的");
      await makeDirection("第二个建的");
      const newest = await makeDirection("最后建的");

      const list = await repo.directions.list();
      expect(list[0].id).toBe(newest.id);
      expect(list.map((d) => d.title)).toEqual([
        "最后建的",
        "第二个建的",
        "第一个建的",
      ]);
    });
  });

  describe("月度统计", () => {
    /**
     * 自己准备数据，不依赖前面用例的残留 ——
     * 「方向排序」那组会清空方向（级联删任务），顺序一变这里就空了。
     */
    it("completionRate 按已完成/总数计算", async () => {
      freezeNow();
      const direction = await makeDirection("统计测试");

      const a = await kepon.createStep({
        directionId: direction.id, title: "统计1", estimatedTime: "30分钟",
        month: CUR, weekNumber: 3, scheduledDate: "2026-10-19", createdBy: "user",
      });
      await kepon.createStep({
        directionId: direction.id, title: "统计2", estimatedTime: "30分钟",
        month: CUR, weekNumber: 3, scheduledDate: "2026-10-20", createdBy: "user",
      });
      await kepon.toggleStep(a.id);

      const stats = await kepon.getMonthStats(CUR);

      expect(stats.month).toBe(CUR);
      expect(stats.totalSteps).toBeGreaterThanOrEqual(2);
      expect(stats.completedSteps).toBeGreaterThanOrEqual(1);
      expect(stats.completionRate).toBe(
        Math.round((stats.completedSteps / stats.totalSteps) * 100),
      );
    });
  });

  /**
   * 越权写入。repository 的 update 是 `.set(patch)`，曾经路由把请求体
   * 原样传进来，客户端多带一个 userId 就能把自己的任务 / Change 挪进
   * 别人的账号（e2e 实测复现过）。这里在 service 层锁死。
   */
  describe("跨用户隔离", () => {
    const OTHER = "kepon-other-user";
    const otherKepon = new KeponService(repoFor(OTHER), OTHER);

    beforeAll(async () => {
      const { db } = await import("@/db/client");
      const { users } = await import("@/db/schema");
      await db.insert(users).values({ id: OTHER, username: "kepon-other" }).onConflictDoNothing();
    });

    /** 模拟请求体里夹带的非法字段，类型上本不该出现。 */
    type AnyPatch = Parameters<KeponService["updateStep"]>[1];

    it("updateStep 忽略 userId / directionId / done 等非白名单字段", async () => {
      freezeNow();
      const mine = await makeDirection("我的方向");
      const theirs = await otherKepon.createDirection({ title: "别人的方向", monthlyTarget: null });
      const step = await kepon.createStep({
        directionId: mine.id, title: "原标题", estimatedTime: null,
        month: CUR, weekNumber: 3, scheduledDate: null, createdBy: "user",
      });

      const updated = await kepon.updateStep(step.id, {
        title: "新标题",
        userId: OTHER,
        directionId: theirs.id,
        done: true,
        createdBy: "ai",
      } as AnyPatch);

      expect(updated.title).toBe("新标题");
      expect(updated.userId).toBe(U);
      expect(updated.directionId).toBe(mine.id);
      expect(updated.done).toBe(false);
      expect(updated.createdBy).toBe("user");
      // 别人那边什么都没多出来
      expect(await otherKepon.getMonthSteps(CUR)).toHaveLength(0);
    });

    it("updateChange 忽略 userId", async () => {
      freezeNow();
      const change = await kepon.createChange({
        title: "我的改变", description: null, month: CUR, date: "2026-10-18",
      });

      await kepon.updateChange(change.id, {
        title: "改过的标题",
        userId: OTHER,
      } as Parameters<KeponService["updateChange"]>[1]);

      const reloaded = await repo.changes.find(change.id);
      expect(reloaded?.userId).toBe(U);
      expect(reloaded?.title).toBe("改过的标题");
    });

    it("createChange 不能关联别人的方向，且不留下半成品", async () => {
      freezeNow();
      const theirs = await otherKepon.createDirection({ title: "别人的方向2", monthlyTarget: null });
      const before = (await kepon.getMonthChangesWithStats(CUR)).length;

      await expect(
        kepon.createChange({
          title: "夹带别人的方向", description: null, month: CUR, date: "2026-10-18",
          directionIds: [theirs.id],
        }),
      ).rejects.toThrow("方向不存在");

      expect((await kepon.getMonthChangesWithStats(CUR)).length).toBe(before);
    });

    it("createChange 不能关联别人的 Moment", async () => {
      freezeNow();
      const theirMoment = await repoFor(OTHER).moments.capture({
        content: "别人的私密记录",
        type: "thought",
      });

      await expect(
        kepon.createChange({
          title: "夹带别人的 Moment", description: null, month: CUR, date: "2026-10-18",
          momentIds: [theirMoment.id],
        }),
      ).rejects.toThrow("Moment 不存在");
    });
  });
});
