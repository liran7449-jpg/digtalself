/**
 * 行为埋点：服务端写入。
 *
 * 只记「做了什么、什么时候」，不记内容。props 里只能放枚举值和数字
 * （路径、耗时、轮数、会话 id），不能放正文、标题、IP。
 *
 * 埋点失败绝不能影响主流程：写库出错只打日志，不抛出。
 */

import { db } from "@/db/client";
import { events } from "@/db/schema";
import { newId } from "@/repositories/sqlite/helpers";

export type EventName =
  | "login"
  | "app_open"
  | "page_time"
  | "nav_click"
  | "ai_message";

export type EventProps = Record<string, string | number | boolean>;

export async function track(userId: string, name: EventName, props?: EventProps): Promise<void> {
  try {
    await db.insert(events).values({ id: newId(), userId, name, props: props ?? null });
  } catch (e) {
    console.error("[track] failed:", name, e instanceof Error ? e.message : e);
  }
}

export async function trackMany(
  userId: string,
  items: { name: EventName; props?: EventProps; at?: Date }[],
): Promise<void> {
  if (items.length === 0) return;
  try {
    await db.insert(events).values(
      items.map((i) => ({
        id: newId(),
        userId,
        name: i.name,
        props: i.props ?? null,
        ...(i.at ? { createdAt: i.at } : {}),
      })),
    );
  } catch (e) {
    console.error("[track] batch failed:", e instanceof Error ? e.message : e);
  }
}
