/**
 * Kepon ChangeRepository - Drizzle/PostgreSQL Implementation
 */

import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import { changes, changeDirections, changeMoments, directions, moments } from "@/db/schema";
import type { Change, Direction } from "@/domain/kepon";
import type { Moment } from "@/domain/models";
import type { ChangeRepository } from "../types";
import { firstOrThrow, newId } from "./helpers";

type Row = typeof changes.$inferSelect;

function toModel(r: Row): Change {
  return {
    id: r.id,
    userId: r.userId,
    title: r.title,
    description: r.description,
    month: r.month,
    date: r.date,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

export function createChangeRepository(userId: string): ChangeRepository {
  return {
    async find(id) {
      const rows = await db
        .select()
        .from(changes)
        .where(and(eq(changes.id, id), eq(changes.userId, userId)))
        .limit(1);
      return rows[0] ? toModel(rows[0]) : null;
    },

    async create(data) {
      if (data.userId !== userId) {
        throw new Error("Cannot create Change for another user");
      }

      const rows = await db
        .insert(changes)
        .values({
          ...data,
          id: newId(),
        })
        .returning();
      return toModel(rows[0]);
    },

    async listByMonth(uid, month) {
      if (uid !== userId) {
        throw new Error("Cannot list Changes for another user");
      }

      const rows = await db
        .select()
        .from(changes)
        .where(and(eq(changes.userId, uid), eq(changes.month, month)))
        .orderBy(desc(changes.date), desc(changes.createdAt));

      return rows.map(toModel);
    },

    async update(id, patch) {
      const rows = await db
        .update(changes)
        .set(patch)
        .where(and(eq(changes.id, id), eq(changes.userId, userId)))
        .returning();

      return toModel(firstOrThrow(rows, "Change", id));
    },

    async remove(id) {
      await db
        .delete(changes)
        .where(and(eq(changes.id, id), eq(changes.userId, userId)));
    },

    // 关联操作：Change ↔ Direction
    async linkDirections(changeId, directionIds) {
      if (directionIds.length === 0) return;

      const change = await this.find(changeId);
      if (!change) throw new Error(`Change 不存在: ${changeId}`);

      const values = directionIds.map((directionId) => ({ changeId, directionId }));
      await db.insert(changeDirections).values(values).onConflictDoNothing();
    },

    async unlinkDirections(changeId, directionIds) {
      if (directionIds.length === 0) return;

      await db
        .delete(changeDirections)
        .where(
          and(
            eq(changeDirections.changeId, changeId),
            inArray(changeDirections.directionId, directionIds)
          )
        );
    },

    async getLinkedDirections(changeId): Promise<Direction[]> {
      const rows = await db
        .select({ direction: directions })
        .from(changeDirections)
        .innerJoin(directions, eq(changeDirections.directionId, directions.id))
        .where(
          and(
            eq(changeDirections.changeId, changeId),
            eq(directions.userId, userId)
          )
        );

      return rows.map((r) => ({
        id: r.direction.id,
        userId: r.direction.userId,
        title: r.direction.title,
        description: r.direction.description,
        monthlyTarget: r.direction.monthlyTarget,
        sortOrder: r.direction.sortOrder,
        archivedAt: r.direction.archivedAt,
        createdAt: r.direction.createdAt,
        updatedAt: r.direction.updatedAt,
      }));
    },

    async linkMoments(changeId, momentIds) {
      if (momentIds.length === 0) return;

      const change = await this.find(changeId);
      if (!change) throw new Error(`Change 不存在: ${changeId}`);

      const values = momentIds.map((momentId) => ({ changeId, momentId }));
      await db.insert(changeMoments).values(values).onConflictDoNothing();
    },

    async unlinkMoments(changeId, momentIds) {
      if (momentIds.length === 0) return;

      await db
        .delete(changeMoments)
        .where(
          and(
            eq(changeMoments.changeId, changeId),
            inArray(changeMoments.momentId, momentIds)
          )
        );
    },

    async getLinkedMoments(changeId) {
      const rows = await db
        .select({ moment: moments })
        .from(changeMoments)
        .innerJoin(moments, eq(changeMoments.momentId, moments.id))
        .where(
          and(
            eq(changeMoments.changeId, changeId),
            eq(moments.userId, userId)
          )
        );

      return rows.map((r) => ({
        id: r.moment.id,
        date: r.moment.date,
        status: r.moment.status as Moment["status"],
        content: r.moment.content,
        mediaPaths: r.moment.mediaPaths,
        occurredAt: r.moment.occurredAt,
        mood: r.moment.mood as Moment["mood"],
        type: r.moment.type as Moment["type"],
        tags: r.moment.tags,
        place: r.moment.place,
        goalId: r.moment.goalId,
        importance: r.moment.importance,
        isMemory: r.moment.isMemory,
        whyItMatters: r.moment.whyItMatters,
        aiSummary: r.moment.aiSummary,
        createdAt: r.moment.createdAt,
        updatedAt: r.moment.updatedAt,
      }));
    },
  };
}
