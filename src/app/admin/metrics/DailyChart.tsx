"use client";

/**
 * 每日停留时长柱状图（单一系列，无图例：标题即说明）。
 *
 * 只画一个量。打开次数、人数和停留时长量纲不同，不做双轴，
 * 放进悬停提示和下方的数据表里。
 */

import { useState } from "react";
import type { DayPoint } from "@/lib/analytics/report";

function fmtMin(ms: number): string {
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m} 分钟`;
  return `${Math.floor(m / 60)} 小时 ${m % 60} 分`;
}

function label(day: string): string {
  const [, m, d] = day.split("-");
  return `${Number(m)}/${Number(d)}`;
}

export function DailyChart({ data }: { data: DayPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...data.map((d) => d.activeMs), 60_000);
  const H = 160;
  // 横轴标签太密时只标一部分
  const step = data.length > 14 ? 5 : data.length > 7 ? 2 : 1;
  const tip = hover !== null ? data[hover] : null;

  return (
    <figure>
      <figcaption className="text-label text-ink-muted">每日停留时长（所有人合计）</figcaption>

      <div className="relative mt-5">
        {/* 仅一条基线 + 顶部刻度，保持安静 */}
        <div className="absolute left-0 right-0 top-0 flex justify-end text-[11px] text-ink-faint">
          {fmtMin(max)}
        </div>
        <div
          className="flex items-end gap-[2px] border-b border-line pt-5"
          style={{ height: H + 20 }}
          onMouseLeave={() => setHover(null)}
        >
          {data.map((d, i) => {
            const h = d.activeMs > 0 ? Math.max(3, Math.round((d.activeMs / max) * H)) : 0;
            return (
              <button
                key={d.day}
                type="button"
                aria-label={`${d.day} 停留 ${fmtMin(d.activeMs)}，打开 ${d.opens} 次，${d.people} 人`}
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                className="group flex h-full flex-1 items-end justify-center"
              >
                <span
                  className={`block w-full max-w-6 rounded-t-[4px] transition-colors ${
                    hover === i ? "bg-brand" : "bg-brand/70"
                  }`}
                  style={{ height: h }}
                />
              </button>
            );
          })}
        </div>

        <div className="mt-2 flex gap-[2px] text-[11px] text-ink-faint">
          {data.map((d, i) => (
            <span key={d.day} className="flex-1 text-center">
              {i % step === 0 || i === data.length - 1 ? label(d.day) : ""}
            </span>
          ))}
        </div>

        {tip && (
          <div
            className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-soft border border-line bg-paper-raised px-3 py-2 text-small shadow-lift"
            style={{ left: `${((hover! + 0.5) / data.length) * 100}%` }}
          >
            <p className="text-ink">{label(tip.day)}</p>
            <p className="text-ink-muted">
              停留 {fmtMin(tip.activeMs)} · 打开 {tip.opens} 次 · {tip.people} 人
            </p>
          </div>
        )}
      </div>

      <details className="mt-4 text-small">
        <summary className="cursor-pointer text-ink-muted hover:text-ink">查看数据</summary>
        <table className="mt-3 w-full text-left">
          <thead className="text-ink-faint">
            <tr>
              <th className="py-1 font-normal">日期</th>
              <th className="py-1 font-normal">停留</th>
              <th className="py-1 font-normal">打开</th>
              <th className="py-1 font-normal">人数</th>
            </tr>
          </thead>
          <tbody className="text-ink">
            {[...data].reverse().map((d) => (
              <tr key={d.day} className="border-t border-line">
                <td className="py-1">{d.day}</td>
                <td className="py-1">{fmtMin(d.activeMs)}</td>
                <td className="py-1">{d.opens}</td>
                <td className="py-1">{d.people}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
