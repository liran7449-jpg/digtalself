/**
 * Kepon NextStepRepository - Drizzle/PostgreSQL Implementation
 */

import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { nextSteps } from "@/db/schema";
import type { NextStep } from "@/domain/kepon";
import type { NextStepRepository } from "../types";
import { firstOrThrow, newId } from "./helpers";

type Row = typeof nextSteps.$inferSelect;

function toModel(r: Row): NextStep {
  return {
    id: r.id,
    userId: r.userId,
    directionId: r.directionId,
    title: r.title,
    estimatedTime: r.estimatedTime,
    month: r.month,
    weekNumber: r.weekNumber,
    scheduledDate: r.scheduledDate,
    done: r.done,
    completedAt: r.completedAt,
    createdBy: r.createdBy as "user" | "ai",
    aiContext: r.aiContext as object | undefined,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

export function createNextStepRepository(userId: string): NextStepRepository {
  return {
    async find(id) {
      const rows = await db
        .select()
        .from(nextSteps)
        .where(and(eq(nextSteps.id, id), eq(nextSteps.userId, userId)))
        .limit(1);
      return rows[0] ? toModel(rows[0]) : null;
    },

    async create(data) {
      if (data.userId !== userId) {
        throw new Error("Cannot create NextStep for another user");
      }

      const rows = await db
        .insert(nextSteps)
        .values({
          ...data,
          id: newId(),
          done: false,
          completedAt: null,
          aiContext: data.aiContext || null,
        })
        .returning();
      return toModel(rows[0]);
    },

    async listByMonthWeek(uid, month, weekNumber) {
      if (uid !== userId) {
        throw new Error("Cannot list NextSteps for another user");
      }

      const rows = await db
        .select()
        .from(nextSteps)
        .where(
          and(
            eq(nextSteps.userId, uid),
            eq(nextSteps.month, month),
            eq(nextSteps.weekNumber, weekNumber)
          )
        )
        .orderBy(nextSteps.scheduledDate, nextSteps.createdAt);

      return rows.map(toModel);
    },

    async listByMonth(uid, month) {
      if (uid !== userId) {
        throw new Error("Cannot list NextSteps for another user");
      }

      const rows = await db
        .select()
        .from(nextSteps)
        .where(and(eq(nextSteps.userId, uid), eq(nextSteps.month, month)))
        .orderBy(
          nextSteps.weekNumber,
          nextSteps.scheduledDate,
          nextSteps.createdAt
        );

      return rows.map(toModel);
    },

    async listByDate(uid, date) {
      if (uid !== userId) {
        throw new Error("Cannot list NextSteps for another user");
      }

      const rows = await db
        .select()
        .from(nextSteps)
        .where(and(eq(nextSteps.userId, uid), eq(nextSteps.scheduledDate, date)))
        .orderBy(nextSteps.createdAt);

      return rows.map(toModel);
    },

    async listByDirection(directionId) {
      const rows = await db
        .select()
        .from(nextSteps)
        .where(and(eq(nextSteps.directionId, directionId), eq(nextSteps.userId, userId)))
        .orderBy(desc(nextSteps.createdAt));

      return rows.map(toModel);
    },

    async update(id, patch) {
      const rows = await db
        .update(nextSteps)
        .set(patch)
        .where(and(eq(nextSteps.id, id), eq(nextSteps.userId, userId)))
        .returning();

      return toModel(firstOrThrow(rows, "NextStep", id));
    },

    async toggleDone(id) {
      const current = await this.find(id);
      if (!current) throw new Error(`NextStep 不存在: ${id}`);

      const newDone = !current.done;
      const now = new Date();

      const rows = await db
        .update(nextSteps)
        .set({
          done: newDone,
          completedAt: newDone ? now : null,
        })
        .where(and(eq(nextSteps.id, id), eq(nextSteps.userId, userId)))
        .returning();

      return toModel(firstOrThrow(rows, "NextStep", id));
    },

    async remove(id) {
      await db
        .delete(nextSteps)
        .where(and(eq(nextSteps.id, id), eq(nextSteps.userId, userId)));
    },

    async removeByDirection(directionId) {
      await db
        .delete(nextSteps)
        .where(and(eq(nextSteps.directionId, directionId), eq(nextSteps.userId, userId)));
    },
  };
}
