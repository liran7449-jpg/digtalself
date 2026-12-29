/**
 * /admin/metrics —— 使用情况（只有 owner 能看）
 *
 * 只展示行为：打开、停留、点了哪个菜单、AI 聊了几轮。不展示任何内容。
 * 非 owner 访问一律 404，不暴露这个页面存在。
 */

import { notFound } from "next/navigation";
import Link from "next/link";
import { AppShell } from "@/components/layout/AppShell";
import { getCurrentUserId } from "@/lib/session";
import { loadReports, type SessionView } from "@/lib/analytics/report";
import { chinaWallClock, formatClock } from "@/domain/day-key";

export const dynamic = "force-dynamic";

const OWNER_ID = "me";
const NAV_LABEL: Record<string, string> = {
  today: "Today",
  moments: "Moments",
  kepon: "Kepon",
  me: "Me",
  ai: "AI ✦",
};

function fmtDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} 秒`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} 分 ${s % 60} 秒`;
  return `${Math.floor(m / 60)} 小时 ${m % 60} 分`;
}

/** 北京时间的「12月28日 17:35」。用自然日期，不用凌晨 4 点日界。 */
function fmtWhen(d: Date): string {
  const bj = chinaWallClock(d);
  return `${bj.getMonth() + 1}月${bj.getDate()}日 ${formatClock(d)}`;
}

function SessionRow({ s }: { s: SessionView }) {
  return (
    <li className="border-l border-line pl-4">
      <p className="text-small text-ink">
        {fmtWhen(s.start)}
        <span className="text-ink-muted">
          {" "}· {s.device === "mobile" ? "手机" : s.device === "desktop" ? "电脑" : "—"} · 停留 {fmtDuration(s.activeMs)}
        </span>
      </p>
      {s.pages.length > 0 && (
        <p className="mt-1 text-small text-ink-muted">
          {s.pages.map((p) => `${p.path} ${fmtDuration(p.ms)}`).join(" → ")}
        </p>
      )}
      {s.navClicks.length > 0 && (
        <p className="mt-1 text-small text-ink-faint">
          点击：{s.navClicks.map((t) => NAV_LABEL[t] ?? t).join("、")}
        </p>
      )}
    </li>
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

  const active = reports.filter((r) => r.sessions.length > 0 || r.logins.length > 0);
  const totalOpens = reports.reduce((n, r) => n + r.sessions.length, 0);
  const totalMs = reports.reduce((n, r) => n + r.totalActiveMs, 0);
  const totalAi = reports.reduce((n, r) => n + r.aiRounds, 0);

  return (
    <AppShell current="/me" width="wide">
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-3">
        <h1 className="whitespace-nowrap font-display text-display text-ink">使用情况</h1>
        <nav className="flex gap-4 whitespace-nowrap text-small">
          {[7, 30].map((d) => (
            <Link
              key={d}
              href={`/admin/metrics?days=${d}`}
              className={d === days ? "font-medium text-ink" : "text-ink-muted hover:text-ink"}
            >
              近 {d} 天
            </Link>
          ))}
        </nav>
      </header>

      <dl className="mt-10 grid grid-cols-2 gap-6 sm:grid-cols-4">
        {[
          ["活跃人数", `${active.length} / ${reports.length}`],
          ["打开次数", String(totalOpens)],
          ["总停留", fmtDuration(totalMs)],
          ["AI 对话轮数", String(totalAi)],
        ].map(([k, v]) => (
          <div key={k}>
            <dt className="text-label text-ink-muted">{k}</dt>
            <dd className="mt-1 text-title text-ink">{v}</dd>
          </div>
        ))}
      </dl>

      <section className="mt-14 space-y-4">
        {reports.map((r) => (
          <details key={r.userId} className="border-b border-line pb-4">
            <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-6 gap-y-1 text-small">
              <span className="w-28 font-medium text-ink">{r.username}</span>
              <span className="text-ink-muted">
                最近：{r.lastSeen ? fmtWhen(r.lastSeen) : "无"}
              </span>
              <span className="text-ink-muted">打开 {r.sessions.length} 次</span>
              <span className="text-ink-muted">停留 {fmtDuration(r.totalActiveMs)}</span>
              <span className="text-ink-muted">登录 {r.logins.length} 次</span>
              <span className="text-ink-muted">
                AI {r.aiRounds} 轮
                {r.aiAvgFirstTokenMs !== null && `（首字平均 ${(r.aiAvgFirstTokenMs / 1000).toFixed(1)} 秒）`}
                {r.aiFailures > 0 && `，失败 ${r.aiFailures}`}
              </span>
            </summary>

            <div className="mt-5 grid gap-8 pl-2 lg:grid-cols-[minmax(0,1fr)_16rem]">
              <div>
                <h3 className="text-label text-ink-muted">每次打开</h3>
                {r.sessions.length === 0 ? (
                  <p className="mt-3 text-small text-ink-faint">这段时间没有打开记录。</p>
                ) : (
                  <ul className="mt-3 space-y-4">
                    {r.sessions.map((s) => (
                      <SessionRow key={s.sid} s={s} />
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-6">
                <div>
                  <h3 className="text-label text-ink-muted">每次登录</h3>
                  {r.logins.length === 0 ? (
                    <p className="mt-3 text-small text-ink-faint">无</p>
                  ) : (
                    <ul className="mt-3 space-y-1 text-small text-ink">
                      {r.logins.map((d) => (
                        <li key={d.toISOString()}>{fmtWhen(d)}</li>
                      ))}
                    </ul>
                  )}
                </div>
                <div>
                  <h3 className="text-label text-ink-muted">菜单点击</h3>
                  <ul className="mt-3 space-y-1 text-small">
                    {Object.keys(NAV_LABEL).map((k) => (
                      <li key={k} className="flex justify-between text-ink">
                        <span>{NAV_LABEL[k]}</span>
                        <span className="text-ink-muted">{r.navCounts[k] ?? 0}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </details>
        ))}
      </section>
    </AppShell>
  );
}
