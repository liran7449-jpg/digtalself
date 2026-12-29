"use client";

/**
 * 任务的时间选择：开始、结束两个时间，时长自动算。
 *
 * 快捷按钮只是填个起点，填完可以随意改 —— 不再把时间限制在几个固定选项里。
 * 存进标题的格式不变（「晚20:00-21:00」），已有任务的排序和编辑不受影响。
 */

import { formatDuration, parseHHMM, slotFromRange } from "@/domain/task-time";

const QUICK = [
  { label: "早起", start: "07:00", end: "07:30" },
  { label: "上午", start: "09:00", end: "10:00" },
  { label: "下午", start: "14:00", end: "15:00" },
  { label: "晚上", start: "20:00", end: "21:00" },
];

export function TimeRangePicker({
  start,
  end,
  onChange,
}: {
  start: string;
  end: string;
  onChange: (next: { start: string; end: string }) => void;
}) {
  const startMin = parseHHMM(start);
  const endMin = parseHHMM(end);
  const duration = startMin !== null && endMin !== null ? endMin - startMin : 0;
  const invalid = start !== "" && end !== "" && duration <= 0;

  const field =
    "rounded-soft border border-line bg-paper px-2 py-1.5 text-small text-ink focus:outline-none focus:ring-2 focus:ring-brand/20";

  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-1.5">
        {QUICK.map((q) => {
          const active = start === q.start && end === q.end;
          return (
            <button
              key={q.label}
              type="button"
              onClick={() => onChange({ start: q.start, end: q.end })}
              className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                active
                  ? "border-brand bg-brand-soft text-ink"
                  : "border-line text-ink-muted hover:border-line-strong hover:text-ink"
              }`}
            >
              {q.label}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="text-xs text-ink-muted" htmlFor="time-start">
          从
        </label>
        <input
          id="time-start"
          type="time"
          value={start}
          onChange={(e) => onChange({ start: e.target.value, end })}
          className={field}
        />
        <label className="text-xs text-ink-muted" htmlFor="time-end">
          到
        </label>
        <input
          id="time-end"
          type="time"
          value={end}
          onChange={(e) => onChange({ start, end: e.target.value })}
          className={field}
        />
        <span className={`text-xs ${invalid ? "text-danger" : "text-ink-muted"}`}>
          {invalid ? "结束要晚于开始" : duration > 0 ? formatDuration(duration) : "不限时间"}
        </span>
      </div>
    </div>
  );
}

/** 供表单拼标题：时间不完整时返回空串，任务就不带时间段 */
export function slotOf(start: string, end: string): string {
  const s = parseHHMM(start);
  const e = parseHHMM(end);
  if (s === null || e === null) return "";
  return slotFromRange(s, e);
}
