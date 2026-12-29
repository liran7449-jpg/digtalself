/**
 * 埋点统计：给 /admin/metrics 用。只读。
 *
 * 一次「打开」= 同一个 sid 的所有事件：
 *   开始 = 最早一条事件时间，结束 = 最晚一条，
 *   时长 = 该 sid 下所有 page_time 的前台时长之和（不是首尾时间差，
 *   后台挂着的时间不算）。
 */

import { db } from "@/db/client";
import { events, users } from "@/db/schema";
import { gte } from "drizzle-orm";

export interface SessionView {
  sid: string;
  start: Date;
  end: Date;
  activeMs: number;
  device: string | null;
  /** 服务端推出的大致地点 / 设备，见 analytics/context.ts */
  location: string | null;
  client: string | null;
  pages: { path: string; ms: number }[];
  navClicks: string[];
}

export interface LoginView {
  at: Date;
  location: string | null;
  client: string | null;
}

export interface UserReport {
  userId: string;
  username: string;
  name: string | null;
  logins: LoginView[];
  sessions: SessionView[];
  totalActiveMs: number;
  navCounts: Record<string, number>;
  aiRounds: number;
  aiAvgFirstTokenMs: number | null;
  aiFailures: number;
  lastSeen: Date | null;
}

type Row = typeof events.$inferSelect;

function str(v: unknown): string | null {
  return typeof v === "string" ? v : null;
}
function num(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

export function buildUserReport(
  user: { id: string; username: string; name: string | null },
  rows: Row[],
): UserReport {
  const bySid = new Map<string, SessionView>();
  const logins: LoginView[] = [];
  const navCounts: Record<string, number> = {};
  let aiRounds = 0;
  let aiFailures = 0;
  const firstTokens: number[] = [];

  for (const e of rows) {
    const p = (e.props ?? {}) as Record<string, unknown>;
    if (e.name === "login") {
      logins.push({ at: e.createdAt, location: str(p.location), client: str(p.client) });
      continue;
    }
    if (e.name === "ai_message") {
      aiRounds++;
      if (p.ok === false) aiFailures++;
      if (num(p.firstTokenMs) > 0) firstTokens.push(num(p.firstTokenMs));
      continue;
    }
    const sid = str(p.sid);
    if (!sid) continue;
    let s = bySid.get(sid);
    if (!s) {
      s = {
        sid,
        start: e.createdAt,
        end: e.createdAt,
        activeMs: 0,
        device: null,
        location: null,
        client: null,
        pages: [],
        navClicks: [],
      };
      bySid.set(sid, s);
    }
    if (e.createdAt < s.start) s.start = e.createdAt;
    if (e.createdAt > s.end) s.end = e.createdAt;

    if (e.name === "app_open") {
      s.device = str(p.device);
      s.location = str(p.location);
      s.client = str(p.client);
    }
    if (e.name === "page_time") {
      const ms = num(p.ms);
      s.activeMs += ms;
      const path = str(p.path) ?? "?";
      const last = s.pages.at(-1);
      if (last && last.path === path) last.ms += ms;
      else s.pages.push({ path, ms });
    }
    if (e.name === "nav_click") {
      const t = str(p.target) ?? "?";
      s.navClicks.push(t);
      navCounts[t] = (navCounts[t] ?? 0) + 1;
    }
  }

  const sessions = [...bySid.values()].sort((a, b) => b.start.getTime() - a.start.getTime());
  const all = [...sessions.map((s) => s.end), ...logins.map((l) => l.at)];

  return {
    userId: user.id,
    username: user.username,
    name: user.name,
    logins: logins.sort((a, b) => b.at.getTime() - a.at.getTime()),
    sessions,
    totalActiveMs: sessions.reduce((n, s) => n + s.activeMs, 0),
    navCounts,
    aiRounds,
    aiAvgFirstTokenMs: firstTokens.length
      ? Math.round(firstTokens.reduce((a, b) => a + b, 0) / firstTokens.length)
      : null,
    aiFailures,
    lastSeen: all.length ? new Date(Math.max(...all.map((d) => d.getTime()))) : null,
  };
}

/** 所有用户（包括 owner）在最近 days 天的报告，按最近活跃排序。 */
export async function loadReports(days: number): Promise<UserReport[]> {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const [allUsers, rows] = await Promise.all([
    db.select({ id: users.id, username: users.username, name: users.name }).from(users),
    db.select().from(events).where(gte(events.createdAt, since)).orderBy(events.createdAt),
  ]);

  const byUser = new Map<string, Row[]>();
  for (const r of rows) {
    const list = byUser.get(r.userId);
    if (list) list.push(r);
    else byUser.set(r.userId, [r]);
  }

  return allUsers
    .map((u) => buildUserReport(u, byUser.get(u.id) ?? []))
    .sort((a, b) => (b.lastSeen?.getTime() ?? 0) - (a.lastSeen?.getTime() ?? 0));
}


export interface DayPoint {
  /** 北京时间自然日 YYYY-MM-DD */
  day: string;
  activeMs: number;
  opens: number;
  /** 当天有过打开的人数 */
  people: number;
}

/** 按北京时间自然日汇总，补齐没有数据的日子（画图要连续的横轴）。 */
export function dailySeries(reports: UserReport[], days: number, now = new Date()): DayPoint[] {
  const key = (d: Date) => {
    const bj = new Date(d.toLocaleString("en-US", { timeZone: "Asia/Shanghai" }));
    return `${bj.getFullYear()}-${String(bj.getMonth() + 1).padStart(2, "0")}-${String(bj.getDate()).padStart(2, "0")}`;
  };
  const buckets = new Map<string, { activeMs: number; opens: number; people: Set<string> }>();
  for (let i = days - 1; i >= 0; i--) {
    buckets.set(key(new Date(now.getTime() - i * 86_400_000)), { activeMs: 0, opens: 0, people: new Set() });
  }
  for (const r of reports) {
    for (const s of r.sessions) {
      const b = buckets.get(key(s.start));
      if (!b) continue;
      b.activeMs += s.activeMs;
      b.opens += 1;
      b.people.add(r.userId);
    }
  }
  return [...buckets].map(([day, b]) => ({ day, activeMs: b.activeMs, opens: b.opens, people: b.people.size }));
}
