/**
 * 埋点上报接口：白名单校验 + 真实落库（digitalself_test）。
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { dropTempDb, useTempDb, TEST_USER_ID } from "@/repositories/test-setup";
import { normalizePath } from "@/lib/analytics/Tracker";

let currentUser: string | null = TEST_USER_ID;
vi.mock("@/lib/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/session")>()),
  getCurrentUserId: async () => currentUser,
}));

const post = async (body: unknown) => {
  const { POST } = await import("./route");
  return POST(new Request("http://x/api/v1/events", { method: "POST", body: JSON.stringify(body) }));
};

const rows = async () => {
  const { db } = await import("@/db/client");
  const { events } = await import("@/db/schema");
  return db.select().from(events);
};

describe("POST /api/v1/events", () => {
  let tempDir: string;
  beforeAll(async () => {
    tempDir = await useTempDb();
  });
  afterAll(() => dropTempDb(tempDir));
  beforeEach(async () => {
    currentUser = TEST_USER_ID;
    const { db } = await import("@/db/client");
    const { events } = await import("@/db/schema");
    await db.delete(events);
  });

  const now = Date.now();
  const sid = "abcdefgh12345678";

  it("合法事件落库，归属当前用户", async () => {
    const res = await post({
      events: [
        { name: "app_open", at: now, props: { sid, path: "/today", device: "mobile" } },
        { name: "page_time", at: now, props: { sid, path: "/today", ms: 42_000 } },
        { name: "nav_click", at: now, props: { sid, from: "/today", target: "kepon" } },
      ],
    });
    expect(res.status).toBe(204);
    const r = await rows();
    expect(r).toHaveLength(3);
    expect(r.every((e) => e.userId === TEST_USER_ID)).toBe(true);
  });

  it("未登录 401，不落库", async () => {
    currentUser = null;
    const res = await post({ events: [{ name: "app_open", at: now, props: { sid, path: "/", device: "desktop" } }] });
    expect(res.status).toBe(401);
    expect(await rows()).toHaveLength(0);
  });

  it("前端不能伪造 login / ai_message", async () => {
    for (const name of ["login", "ai_message"]) {
      const res = await post({ events: [{ name, at: now, props: { sid } }] });
      expect(res.status).toBe(400);
    }
    expect(await rows()).toHaveLength(0);
  });

  it("拒绝多余字段和自由文本（不让内容进埋点表）", async () => {
    const bad = [
      { name: "app_open", at: now, props: { sid, path: "/today", device: "mobile", content: "日记正文" } },
      { name: "nav_click", at: now, props: { sid, from: "/today", target: "其他" } },
      { name: "page_time", at: now, props: { sid, path: "/today 日记", ms: 1000 } },
      { name: "page_time", at: now, props: { sid, path: "/today", ms: 1000 }, userId: "u_other" },
    ];
    for (const e of bad) expect((await post({ events: [e] })).status).toBe(400);
    expect(await rows()).toHaveLength(0);
  });

  it("客户端时间超出范围时改用服务器时间", async () => {
    await post({ events: [{ name: "app_open", at: now + 365 * 86400_000, props: { sid, path: "/", device: "desktop" } }] });
    const [r] = await rows();
    expect(Math.abs(r.createdAt.getTime() - Date.now())).toBeLessThan(60_000);
  });
});

describe("normalizePath", () => {
  it("把 id 和日期归一，避免同一页面被拆成很多条", () => {
    expect(normalizePath("/moments/01MAXVAXF5WFKA55EPA48T57N0")).toBe("/moments/_id");
    expect(normalizePath("/days/2026-12-28")).toBe("/days/_date");
    expect(normalizePath("/today?x=1")).toBe("/today");
  });
});
