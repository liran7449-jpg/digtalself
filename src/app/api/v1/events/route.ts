/**
 * POST /api/v1/events
 *
 * 前端批量上报行为埋点（sendBeacon）。只接受白名单内的事件和字段：
 * login、ai_message 由服务端自己记，前端不能伪造。
 * 字段全部是枚举或数字，不接受任何自由文本，避免把内容带进埋点表。
 */

import { z } from "zod";
import { getCurrentUserId } from "@/lib/session";
import { trackMany } from "@/lib/analytics/track";
import { requestContext } from "@/lib/analytics/context";

const NAV_TARGETS = ["today", "moments", "kepon", "me", "ai"] as const;

const sid = z.string().regex(/^[A-Za-z0-9_-]{8,40}$/);
const path = z.string().max(64).regex(/^\/[A-Za-z0-9/_-]*$/);
const device = z.enum(["mobile", "desktop"]);
/** 客户端时间戳（毫秒）。只用于排序，入库前会夹到合理范围。 */
const at = z.number().int().positive();

const item = z.discriminatedUnion("name", [
  z.object({ name: z.literal("app_open"), at, props: z.object({ sid, path, device }).strict() }).strict(),
  z.object({
    name: z.literal("page_time"),
    at,
    props: z.object({ sid, path, ms: z.number().int().min(0).max(6 * 60 * 60 * 1000) }).strict(),
  }).strict(),
  z.object({
    name: z.literal("nav_click"),
    at,
    props: z.object({ sid, from: path, target: z.enum(NAV_TARGETS) }).strict(),
  }).strict(),
]);

const body = z.object({ events: z.array(item).min(1).max(50) }).strict();

const DAY_MS = 24 * 60 * 60 * 1000;

export async function POST(req: Request) {
  const userId = await getCurrentUserId();
  if (!userId) return new Response(null, { status: 401 });

  // sendBeacon 的 Content-Type 不一定是 application/json，按文本读再解析
  let raw: unknown;
  try {
    raw = JSON.parse(await req.text());
  } catch {
    return new Response(null, { status: 400 });
  }

  const parsed = body.safeParse(raw);
  if (!parsed.success) return new Response(null, { status: 400 });

  const now = Date.now();
  // 属地和设备由服务端从请求头推出，前端无法伪造；只挂在「打开」事件上
  const ctx = requestContext(req.headers);
  await trackMany(
    userId,
    parsed.data.events.map((e) => ({
      name: e.name,
      props: e.name === "app_open" ? { ...e.props, ...ctx } : e.props,
      // 客户端时钟不可信：超出「过去 24 小时 ~ 现在」就用服务器时间
      at: new Date(e.at > now || e.at < now - DAY_MS ? now : e.at),
    })),
  );

  return new Response(null, { status: 204 });
}
