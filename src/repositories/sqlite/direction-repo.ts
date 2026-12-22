/**
 * Kepon DirectionRepository
 *
 * 「方向」独立于 goals 表 —— 删一个方向不会碰到 Goals 页的目标，
 * 反之亦然。
 */

import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { directions } from "@/db/schema";
import type { Direction } from "@/domain/kepon";
import type { DirectionRepository } from "../types";
import { firstOrThrow, newId } from "./helpers";

type Row = typeof directions.$inferSelect;

function toModel(r: Row): Direction {
  return {
    id: r.id,
    userId: r.userId,
    title: r.title,
    description: r.description,
    monthlyTarget: r.monthlyTarget,
    sortOrder: r.sortOrder,
    archivedAt: r.archivedAt,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

export function createDirectionRepository(userId: string): DirectionRepository {
  return {
    async find(id) {
      const rows = await db
        .select()
        .from(directions)
        .where(and(eq(directions.id, id), eq(directions.userId, userId)))
        .limit(1);
      return rows[0] ? toModel(rows[0]) : null;
    },

    /**
     * 只列未归档的。
     *
     * sortOrder 升序（新建的是 MIN-1，所以排最前）；
     * 同序时按创建时间**倒序**，新的在前 —— 和「新方向排最前」一致。
     * 迁移进来的历史数据 sortOrder 全是 0，靠这个次级键区分。
     */
    async list() {
      const rows = await db
        .select()
        .from(directions)
        .where(and(eq(directions.userId, userId), isNull(directions.archivedAt)))
        .orderBy(asc(directions.sortOrder), desc(directions.createdAt));
      return rows.map(toModel);
    },

    /**
     * 新方向排到**最前面**。
     *
     * 刚建的方向是用户当下最关注的，需要立刻填本月目标、点 AI 拆解；
     * 排到末尾会让它在长列表里需要滚动才能找到。
     * 用 MIN - 1 而不是重排所有行：O(1) 写入，不动其他记录。
     * COALESCE 处理第一条的情况（MIN 为 NULL）。
     */
    async create(input) {
      const [{ head }] = await db
        .select({
          head: sql<number>`COALESCE(MIN(${directions.sortOrder}), 1) - 1`,
        })
        .from(directions)
        .where(eq(directions.userId, userId));

      const rows = await db
        .insert(directions)
        .values({
          id: newId(),
          userId,
          title: input.title,
          description: input.description ?? null,
          monthlyTarget: input.monthlyTarget ?? null,
          sortOrder: head,
        })
        .returning();
      return toModel(rows[0]);
    },

    async update(id, patch) {
      const rows = await db
        .update(directions)
        .set(patch)
        .where(and(eq(directions.id, id), eq(directions.userId, userId)))
        .returning();
      return toModel(firstOrThrow(rows, "Direction", id));
    },

    /**
     * 硬删除。外键 cascade 会连带删掉它名下的 next_steps 和
     * change_directions 关联 —— 这是预期行为（任务属于方向）。
     * Moment 不受影响：Moment 和 next_steps 之间没有级联。
     */
    async remove(id) {
      const rows = await db
        .delete(directions)
        .where(and(eq(directions.id, id), eq(directions.userId, userId)))
        .returning({ id: directions.id });
      firstOrThrow(rows, "Direction", id);
    },

    async archive(id) {
      const rows = await db
        .update(directions)
        .set({ archivedAt: new Date() })
        .where(and(eq(directions.id, id), eq(directions.userId, userId)))
        .returning();
      return toModel(firstOrThrow(rows, "Direction", id));
    },
  };
}
