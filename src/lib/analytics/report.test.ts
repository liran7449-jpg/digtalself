import { describe, expect, it } from "vitest";
import { buildUserReport } from "./report";

const U = { id: "me", username: "ran", name: "Ran" };
const t = (iso: string) => new Date(iso);
let n = 0;
const ev = (name: string, at: string, props: Record<string, unknown> = {}) => ({
  id: String(++n),
  userId: "me",
  name,
  props: props as Record<string, string | number | boolean>,
  createdAt: t(at),
});

describe("buildUserReport", () => {
  it("每次打开的时长 = 前台停留之和，不是首尾时间差", () => {
    const r = buildUserReport(U, [
      ev("app_open", "2026-12-28T09:35:00Z", { sid: "s1", path: "/today", device: "mobile" }),
      ev("page_time", "2026-12-28T09:35:40Z", { sid: "s1", path: "/today", ms: 40_000 }),
      ev("nav_click", "2026-12-28T09:35:40Z", { sid: "s1", from: "/today", target: "moments" }),
      // 中间切到后台 10 分钟，不算
      ev("page_time", "2026-12-28T09:47:50Z", { sid: "s1", path: "/moments", ms: 130_000 }),
    ]);
    expect(r.sessions).toHaveLength(1);
    const s = r.sessions[0];
    expect(s.activeMs).toBe(170_000);
    expect(s.start).toEqual(t("2026-12-28T09:35:00Z"));
    expect(s.device).toBe("mobile");
    expect(s.pages).toEqual([
      { path: "/today", ms: 40_000 },
      { path: "/moments", ms: 130_000 },
    ]);
    expect(r.navCounts).toEqual({ moments: 1 });
  });

  it("不同 sid 是不同的打开，按时间倒序；登录单独列", () => {
    const r = buildUserReport(U, [
      ev("login", "2026-12-28T09:00:00Z"),
      ev("app_open", "2026-12-28T09:01:00Z", { sid: "a", path: "/", device: "desktop" }),
      ev("app_open", "2026-12-28T13:00:00Z", { sid: "b", path: "/", device: "mobile" }),
    ]);
    expect(r.sessions.map((s) => s.sid)).toEqual(["b", "a"]);
    expect(r.logins).toEqual([t("2026-12-28T09:00:00Z")]);
    expect(r.lastSeen).toEqual(t("2026-12-28T13:00:00Z"));
  });

  it("AI 轮数、失败数、平均首字耗时", () => {
    const r = buildUserReport(U, [
      ev("ai_message", "2026-12-28T10:00:00Z", { round: 1, firstTokenMs: 4000, totalMs: 9000, ok: true }),
      ev("ai_message", "2026-12-28T10:01:00Z", { round: 2, firstTokenMs: 6000, totalMs: 9000, ok: true }),
      ev("ai_message", "2026-12-28T10:02:00Z", { round: 3, firstTokenMs: -1, totalMs: 30000, ok: false }),
    ]);
    expect(r.aiRounds).toBe(3);
    expect(r.aiFailures).toBe(1);
    expect(r.aiAvgFirstTokenMs).toBe(5000);
  });

  it("没有任何事件的用户也出现在报告里", () => {
    const r = buildUserReport(U, []);
    expect(r.sessions).toEqual([]);
    expect(r.lastSeen).toBeNull();
  });
});
