/**
 * /admin/metrics —— 使用情况（只有 owner 能看）
 *
 * 只展示行为：打开、停留、点了哪个菜单、AI 聊了几轮，以及登录 / 打开时的
 * 大致地点和设备。不展示任何内容。非 owner 访问一律 404。
 */

import { notFound } from "next/navigation";
import Link from "next/link";
import { AppShell } from "@/components/layout/AppShell";
import { getCurrentUserId } from "@/lib/session";
import { OWNER_ID } from "@/lib/analytics/owner";
import { dailySeries, loadReports, type SessionView, type UserReport } from "@/lib/analytics/report";
import { chinaWallClock, formatClock } from "@/domain/day-key";
import { DailyChart } from "./DailyChart";

export const dynamic = "force-dynamic";

const NAV_LABEL: Record<string, string> = {
  today: "Today",
  moments: "Moments",
  kepon: "Kepon",
  me: "Me",
  ai: "AI ✦",
};

const PATH_LABEL: Record<string, string> = {
  "/today": "Today",
  "/moments": "Moments",
  "/moments/_id": "记录详情",
  "/kepon": "Kepon",
  "/me": "Me",
  "/days/_date": "某一天",
  "/changelog": "更新日志",
  "/admin/metrics": "使用情况",
};

function fmtDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} 秒`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} 分 ${s % 60} 秒`;
  return `${Math.floor(m / 60)} 小时 ${m % 60} 分`;
}

/** 北京时间的「12月28日 17:35」 */
function fmtWhen(d: Date): string {
  const bj = chinaWallClock(d);
  return `${bj.getMonth() + 1}月${bj.getDate()}日 ${formatClock(d)}`;
}

function fmtAgo(d: Date | null): string {
  if (!d) return "没来过";
  const min = Math.floor((Date.now() - d.getTime()) / 60000);
  if (min < 1) return "刚刚";
  if (min < 60) return `${min} 分钟前`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} 小时前`;
  return `${Math.floor(h / 24)} 天前`;
}

function Meta({ location, client }: { location: string | null; client: string | null }) {
  const parts = [location, client].filter(Boolean);
  if (parts.length === 0) return null;
  return <p className="mt-1 text-small text-ink-faint">{parts.join(" · ")}</p>;
}

function SessionItem({ s }: { s: SessionView }) {
  return (
    <li className="relative pl-5">
      <span className="absolute left-0 top-2 size-1.5 rounded-full bg-brand/60" aria-hidden />
      <p className="text-small text-ink">
        {fmtWhen(s.start)}
        <span className="text-ink-muted"> · 停留 {fmtDuration(s.activeMs)}</span>
      </p>
      <Meta
        location={s.location}
        client={s.client ?? (s.device === "mobile" ? "手机" : s.device === "desktop" ? "电脑" : null)}
      />
      {s.pages.length > 0 && (
        <p className="mt-1 text-small text-ink-muted">
          {s.pages.map((p) => `${PATH_LABEL[p.path] ?? p.path} ${fmtDuration(p.ms)}`).join(" → ")}
        </p>
      )}
      {s.navClicks.length > 0 && (
        <p className="mt-1 text-small text-ink-faint">
          点了 {s.navClicks.map((t) => NAV_LABEL[t] ?? t).join("、")}
        </p>
      )}
    </li>
  );
}

function UserRow({ r }: { r: UserReport }) {
  const idle = r.sessions.length === 0 && r.logins.length === 0;
  const maxNav = Math.max(1, ...Object.values(r.navCounts));
  return (
    <details className="group border-t border-line">
      <summary className="flex cursor-pointer list-none flex-wrap items-baseline gap-x-6 gap-y-1 py-4 [&::-webkit-details-marker]:hidden">
        <span className="flex w-32 items-baseline gap-2">
          <span
            className={`size-1.5 shrink-0 translate-y-[-2px] rounded-full ${idle ? "bg-line-strong" : "bg-brand"}`}
            aria-hidden
          />
          <span className={`font-medium ${idle ? "text-ink-muted" : "text-ink"}`}>{r.username}</span>
        </span>
        <span className="w-24 text-small text-ink-muted">{fmtAgo(r.lastSeen)}</span>
        <span className="text-small text-ink-muted">
          打开 {r.sessions.length} 次 · 停留 {fmtDuration(r.totalActiveMs)} · 登录 {r.logins.length} 次 · AI {r.aiRounds} 轮
        </span>
        <span className="ml-auto text-small text-ink-faint transition-transform group-open:rotate-90" aria-hidden>
          ›
        </span>
      </summary>

      <div className="grid gap-10 pb-8 pl-3.5 pt-2 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <section>
          <h3 className="text-label text-ink-muted">每次打开</h3>
          {r.sessions.length === 0 ? (
            <p className="mt-3 text-small text-ink-faint">这段时间没有打开记录。</p>
          ) : (
            <ul className="mt-4 space-y-5">
              {r.sessions.map((s) => (
                <SessionItem key={s.sid} s={s} />
              ))}
            </ul>
          )}
        </section>

        <aside className="space-y-8">
          <section>
            <h3 className="text-label text-ink-muted">每次登录</h3>
            {r.logins.length === 0 ? (
              <p className="mt-3 text-small text-ink-faint">这段时间没有登录。</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {r.logins.map((l) => (
                  <li key={l.at.toISOString()}>
                    <p className="text-small text-ink">{fmtWhen(l.at)}</p>
                    <Meta location={l.location} client={l.client} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h3 className="text-label text-ink-muted">菜单点击</h3>
            <ul className="mt-3 space-y-2">
              {Object.keys(NAV_LABEL).map((k) => {
                const n = r.navCounts[k] ?? 0;
                return (
                  <li key={k} className="grid grid-cols-[4.5rem_1fr_2rem] items-center gap-3 text-small">
                    <span className="text-ink">{NAV_LABEL[k]}</span>
                    <span className="h-1.5 rounded-full bg-paper-sunken">
                      <span
                        className="block h-full rounded-full bg-brand/60"
                        style={{ width: `${(n / maxNav) * 100}%` }}
                      />
                    </span>
                    <span className="text-right text-ink-muted">{n}</span>
                  </li>
                );
              })}
            </ul>
          </section>

          {r.aiRounds > 0 && (
            <section>
              <h3 className="text-label text-ink-muted">AI 对话</h3>
              <p className="mt-3 text-small text-ink">
                {r.aiRounds} 轮
                {r.aiAvgFirstTokenMs !== null && (
                  <span className="text-ink-muted"> · 首字平均 {(r.aiAvgFirstTokenMs / 1000).toFixed(1)} 秒</span>
                )}
                {r.aiFailures > 0 && <span className="text-ink-muted"> · 失败 {r.aiFailures} 次</span>}
              </p>
            </section>
          )}
        </aside>
      </div>
    </details>
  );
}

export default async function MetricsPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>;
}) {
  const userId = await getCurrentUserId();
  if (userId !== OWNER_ID) notFound();

  const { days: daysParam } = await searchParams;
  const days = daysParam === "30" ? 30 : 7;
  const reports = await loadReports(days);
  const series = dailySeries(reports, days);

  const active = reports.filter((r) => r.sessions.length > 0 || r.logins.length > 0);
  const stats: [string, string][] = [
    ["活跃", `${active.length} / ${reports.length} 人`],
    ["打开", `${reports.reduce((n, r) => n + r.sessions.length, 0)} 次`],
    ["停留", fmtDuration(reports.reduce((n, r) => n + r.totalActiveMs, 0))],
    ["AI 对话", `${reports.reduce((n, r) => n + r.aiRounds, 0)} 轮`],
  ];

  return (
    <AppShell current="/me" width="wide">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div>
          <p className="text-label text-ink-faint">仅你可见</p>
          <h1 className="mt-1 font-display text-title text-ink">使用情况</h1>
        </div>
        <nav className="flex rounded-soft border border-line p-0.5 text-small" aria-label="时间范围">
          {[7, 30].map((d) => (
            <Link
              key={d}
              href={`/admin/metrics?days=${d}`}
              aria-current={d === days ? "page" : undefined}
              className={`whitespace-nowrap rounded-[6px] px-3 py-1 transition-colors ${
                d === days ? "bg-paper-raised text-ink shadow-lift" : "text-ink-muted hover:text-ink"
              }`}
            >
              近 {d} 天
            </Link>
          ))}
        </nav>
      </header>

      <dl className="mt-10 grid grid-cols-2 border-y border-line sm:grid-cols-4">
        {stats.map(([k, v], i) => (
          <div
            key={k}
            className={`py-5 ${i % 2 === 1 ? "pl-5" : ""} sm:pl-5 ${i === 0 ? "sm:pl-0" : "sm:border-l sm:border-line"}`}
          >
            <dt className="text-label text-ink-muted">{k}</dt>
            <dd className="mt-1.5 text-lead text-ink">{v}</dd>
          </div>
        ))}
      </dl>

      <section className="mt-12">
        <h2 className="text-label text-ink-muted">每个人</h2>
        <div className="mt-3 border-b border-line">
          {reports.map((r) => (
            <UserRow key={r.userId} r={r} />
          ))}
        </div>
      </section>

      <section className="mt-14">
        <DailyChart data={series} />
      </section>

      <p className="mt-10 text-small text-ink-faint">
        只统计行为，不包含任何记录和对话内容。地点来自网络出口，开代理时可能不准。
      </p>
    </AppShell>
  );
}
