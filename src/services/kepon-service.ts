/**
 * KeponService - 核心业务逻辑
 *
 * 负责：
 * - Direction（方向）的 CRUD
 * - NextStep 的 CRUD 操作
 * - Change 的 CRUD 操作
 * - 月度统计
 *
 * 「方向」独立于 Goals 页的目标体系，各自存储、各自删除。
 */

import type { Repositories } from "@/repositories/types";
import type {
  Direction,
  DirectionWithProgress,
  NextStep,
  NextStepWithDirection,
  Change,
  ChangeWithStats,
  MonthStats,
} from "@/domain/kepon";
import { keponTimeService } from "./kepon-time-service";
import { compareByScheduledTime } from "@/domain/task-time";

export class KeponService {
  constructor(
    private repos: Repositories,
    private userId: string,
  ) {}

  // ==================== NextStep 操作 ====================

  /**
   * 创建任务（用户手动或 AI 生成）
   */
  async createStep(data: {
    directionId: string;
    title: string;
    estimatedTime: string | null;
    month: string;
    weekNumber: number;
    scheduledDate: string | null;
    createdBy: "user" | "ai";
    aiContext?: object;
  }): Promise<NextStep> {
    // 验证方向属于当前用户（find 已带 userId 过滤）
    const direction = await this.repos.directions.find(data.directionId);
    if (!direction) {
      throw new Error(`方向不存在：${data.directionId}`);
    }

    // 如果是历史月份，不允许创建
    if (keponTimeService.isHistoryMonth(data.month)) {
      throw new Error("不能在历史月份创建任务");
    }

    return this.repos.nextSteps.create({
      userId: this.userId,
      ...data,
    });
  }

  /**
   * 批量创建任务（AI 拆解时使用）
   */
  async createSteps(
    steps: Array<{
      directionId: string;
      title: string;
      estimatedTime: string;
      month: string;
      weekNumber: number;
      scheduledDate: string;
      aiContext?: object;
    }>
  ): Promise<NextStep[]> {
    const results: NextStep[] = [];

    for (const step of steps) {
      const created = await this.createStep({
        ...step,
        createdBy: "ai",
      });
      results.push(created);
    }

    return results;
  }

  /**
   * 更新任务
   */
  async updateStep(
    stepId: string,
    patch: {
      title?: string;
      estimatedTime?: string | null;
      scheduledDate?: string | null;
      weekNumber?: number;
    }
  ): Promise<NextStep> {
    // 检查任务是否存在
    const step = await this.repos.nextSteps.find(stepId);
    if (!step) {
      throw new Error(`NextStep ${stepId} 不存在`);
    }

    // 如果是历史月份，不允许修改
    if (keponTimeService.isHistoryMonth(step.month)) {
      throw new Error("不能修改历史月份的任务");
    }

    /**
     * 逐字段挑出来再写库，不把 patch 整个传下去。
     *
     * repository 的 update 是 `.set(patch)`，TypeScript 类型挡不住运行时
     * 多出来的字段 —— 曾经路由直接把请求体传进来，客户端带上
     * `userId` / `directionId` 就能把自己的任务挪进别人的账号。
     */
    const { title, estimatedTime, scheduledDate, weekNumber } = patch;
    return this.repos.nextSteps.update(stepId, {
      ...(title !== undefined && { title }),
      ...(estimatedTime !== undefined && { estimatedTime }),
      ...(scheduledDate !== undefined && { scheduledDate }),
      ...(weekNumber !== undefined && { weekNumber }),
    });
  }

  /**
   * 切换任务完成状态
   */
  async toggleStep(stepId: string): Promise<NextStep> {
    const step = await this.repos.nextSteps.find(stepId);
    if (!step) {
      throw new Error(`NextStep ${stepId} 不存在`);
    }

    // 历史月份也可以标记完成（补记）
    return this.repos.nextSteps.toggleDone(stepId);
  }

  /**
   * 删除任务
   */
  async deleteStep(stepId: string): Promise<void> {
    const step = await this.repos.nextSteps.find(stepId);
    if (!step) {
      throw new Error(`NextStep ${stepId} 不存在`);
    }

    // 如果是历史月份，不允许删除
    if (keponTimeService.isHistoryMonth(step.month)) {
      throw new Error("不能删除历史月份的任务");
    }

    await this.repos.nextSteps.remove(stepId);
  }

  /**
   * 获取某月的所有任务
   */
  async getMonthSteps(month: string): Promise<NextStep[]> {
    return this.repos.nextSteps.listByMonth(this.userId, month);
  }

  /**
   * 获取某月某周的任务
   */
  async getWeekSteps(month: string, week: number): Promise<NextStep[]> {
    return this.repos.nextSteps.listByMonthWeek(this.userId, month, week);
  }

  /**
   * 某一天的任务，带方向名。Today 页面用。
   *
   * 按标题里的时间段排序，让「晨7:00」排在「晚9:00」前面。
   */
  async getStepsByDate(date: string): Promise<NextStepWithDirection[]> {
    const [steps, directions] = await Promise.all([
      this.repos.nextSteps.listByDate(this.userId, date),
      this.repos.directions.list(),
    ]);

    const titleById = new Map(directions.map((d) => [d.id, d.title]));

    return steps
      .map((step) => ({
        ...step,
        directionTitle: titleById.get(step.directionId) ?? "未知方向",
      }))
      .sort(compareByScheduledTime);
  }

  /**
   * 获取某月的任务，带方向名
   */
  async getMonthStepsWithDirection(month: string): Promise<NextStepWithDirection[]> {
    const [steps, directions] = await Promise.all([
      this.getMonthSteps(month),
      this.repos.directions.list(),
    ]);

    const titleById = new Map(directions.map((d) => [d.id, d.title]));

    return steps.map((step) => ({
      ...step,
      directionTitle: titleById.get(step.directionId) ?? "未知方向",
    }));
  }

  // ==================== Change 操作 ====================

  /**
   * 创建改变记录
   */
  async createChange(data: {
    title: string;
    description: string | null;
    month: string;
    date: string;
    directionIds?: string[];
    momentIds?: string[];
  }): Promise<Change> {
    /**
     * 关联的方向 / Moment 必须是自己的。
     *
     * 关联表只存两个 id，不带 user_id，写入时不校验就能挂上别人的数据。
     * 先校验再建 Change，避免校验失败时留下一条没有关联的半成品。
     * find 都带 userId 过滤，别人的 id 和不存在的 id 一样查不到。
     */
    for (const id of data.directionIds ?? []) {
      if (!(await this.repos.directions.find(id))) {
        throw new Error(`方向不存在：${id}`);
      }
    }
    for (const id of data.momentIds ?? []) {
      if (!(await this.repos.moments.find(id))) {
        throw new Error(`Moment 不存在：${id}`);
      }
    }

    const change = await this.repos.changes.create({
      userId: this.userId,
      title: data.title,
      description: data.description,
      month: data.month,
      date: data.date,
    });

    // 关联方向
    if (data.directionIds && data.directionIds.length > 0) {
      await this.repos.changes.linkDirections(change.id, data.directionIds);
    }

    // 关联 Moments
    if (data.momentIds && data.momentIds.length > 0) {
      await this.repos.changes.linkMoments(change.id, data.momentIds);
    }

    return change;
  }

  /**
   * 更新改变记录
   */
  async updateChange(
    changeId: string,
    patch: {
      title?: string;
      description?: string | null;
    }
  ): Promise<Change> {
    const change = await this.repos.changes.find(changeId);
    if (!change) {
      throw new Error(`Change ${changeId} 不存在`);
    }

    // 历史月份也可以修改 Change（补充说明）
    // 同 updateStep：只取允许的字段，不把 patch 整个传给 `.set()`
    const { title, description } = patch;
    return this.repos.changes.update(changeId, {
      ...(title !== undefined && { title }),
      ...(description !== undefined && { description }),
    });
  }

  /**
   * 删除改变记录
   */
  async deleteChange(changeId: string): Promise<void> {
    const change = await this.repos.changes.find(changeId);
    if (!change) {
      throw new Error(`Change ${changeId} 不存在`);
    }

    await this.repos.changes.remove(changeId);
  }

  /**
   * 获取某月的改变记录
   */
  async getMonthChanges(month: string): Promise<Change[]> {
    return this.repos.changes.listByMonth(this.userId, month);
  }

  /**
   * 获取某月的改变记录，带统计信息
   */
  async getMonthChangesWithStats(month: string): Promise<ChangeWithStats[]> {
    const changes = await this.getMonthChanges(month);

    const results: ChangeWithStats[] = [];

    for (const change of changes) {
      const [directions, moments] = await Promise.all([
        this.repos.changes.getLinkedDirections(change.id),
        this.repos.changes.getLinkedMoments(change.id),
      ]);

      results.push({
        ...change,
        directionCount: directions.length,
        momentCount: moments.length,
        directions: directions.map((d) => ({ id: d.id, title: d.title })),
        moments: moments.map((m) => ({ id: m.id, content: m.content })),
      });
    }

    return results;
  }

  // ==================== Direction（方向）操作 ====================

  /**
   * 列出所有方向，带本月进度
   */
  async getDirections(month?: string): Promise<DirectionWithProgress[]> {
    const target = month ?? keponTimeService.getCurrentMonth();
    const [directions, steps] = await Promise.all([
      this.repos.directions.list(),
      this.repos.nextSteps.listByMonth(this.userId, target),
    ]);

    return directions.map((d) => {
      const mine = steps.filter((s) => s.directionId === d.id);
      return {
        ...d,
        progress: {
          total: mine.length,
          completed: mine.filter((s) => s.done).length,
        },
      };
    });
  }

  async createDirection(input: {
    title: string;
    description?: string | null;
    monthlyTarget?: string | null;
  }): Promise<Direction> {
    const title = input.title.trim();
    if (!title) throw new Error("方向名称不能为空");

    return this.repos.directions.create({ ...input, title });
  }

  async updateDirection(
    directionId: string,
    patch: { title?: string; description?: string | null; monthlyTarget?: string | null },
  ): Promise<Direction> {
    const direction = await this.repos.directions.find(directionId);
    if (!direction) throw new Error(`方向不存在：${directionId}`);

    return this.repos.directions.update(directionId, patch);
  }

  /**
   * 删除方向。
   *
   * 级联删掉它名下的任务（任务属于方向），但**不碰 Moment** ——
   * 用户的生活记录和方向之间没有级联关系。
   * 也完全不影响 Goals 页的目标，两者是独立的表。
   */
  async deleteDirection(directionId: string): Promise<void> {
    const direction = await this.repos.directions.find(directionId);
    if (!direction) throw new Error(`方向不存在：${directionId}`);

    await this.repos.directions.remove(directionId);
  }

  /** 更新本月目标。传 null 清空。 */
  async updateMonthlyTarget(directionId: string, target: string | null): Promise<void> {
    const direction = await this.repos.directions.find(directionId);
    if (!direction) throw new Error(`方向不存在：${directionId}`);

    await this.repos.directions.update(directionId, { monthlyTarget: target });
  }

  // ==================== 统计 ====================

  /**
   * 获取某月的统计数据
   */
  async getMonthStats(month: string): Promise<MonthStats> {
    const [steps, changes, directions] = await Promise.all([
      this.getMonthSteps(month),
      this.getMonthChanges(month),
      this.repos.directions.list(),
    ]);

    const completedSteps = steps.filter(s => s.done).length;
    const completionRate = steps.length > 0
      ? Math.round((completedSteps / steps.length) * 100)
      : 0;

    return {
      month,
      totalSteps: steps.length,
      completedSteps,
      totalChanges: changes.length,
      activeDirections: directions.length,
      completionRate,
    };
  }
}
