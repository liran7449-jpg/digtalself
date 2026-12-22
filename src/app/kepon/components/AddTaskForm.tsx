/**
 * AddTaskForm - 手动添加任务
 *
 * 出现在某一天的分组下（日期已定），或空周的占位块里（需要选日期）。
 *
 * 标题按统一格式存：「10月19日周一晚8:00-8:45 做什么」。
 * 用户只填时间段和内容，日期前缀由这里拼好 —— 格式一致是排序和
 * 跨方向避冲突的前提，不能指望手输时每次都写对。
 */

"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { formatDateLabel } from "@/domain/task-time";
import { keponTimeService } from "@/services/kepon-time-service";
import type { DirectionWithProgress } from "@/domain/kepon";

interface AddTaskFormProps {
  /** 已指定日期时传入；空周场景下不传，由用户选 */
  date?: string;
  month: string;
  weekNumber: number;
  directions: DirectionWithProgress[];
  onSuccess: () => void;
  onCancel: () => void;
}

/** 常用时段，覆盖「工作日晚上 / 周末整块时间」两类 */
const SLOT_PRESETS = [
  { label: "晚 8:00-9:00", value: "晚8:00-9:00" },
  { label: "晚 9:00-10:00", value: "晚9:00-10:00" },
  { label: "上午 9:00-10:30", value: "上午9:00-10:30" },
  { label: "下午 2:00-3:30", value: "下午2:00-3:30" },
] as const;

export function AddTaskForm({
  date,
  month,
  weekNumber,
  directions,
  onSuccess,
  onCancel,
}: AddTaskFormProps) {
  const weeks = keponTimeService.getAllWeeksInMonth(month);
  const fallbackDate =
    weeks.find((w) => w.weekNumber === weekNumber)?.start ?? `${month}-01`;

  const [targetDate, setTargetDate] = useState(date ?? fallbackDate);
  const [directionId, setDirectionId] = useState(directions[0]?.id ?? "");
  const [slot, setSlot] = useState<string>(SLOT_PRESETS[0].value);
  const [content, setContent] = useState("");
  const [estimatedTime, setEstimatedTime] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() || !directionId) return;

    try {
      setSaving(true);
      setError(null);

      // 日期归属哪一周由 keponTimeService 判定，和 UI 的周 tab 用同一套规则
      const hit = weeks.find((w) => targetDate >= w.start && targetDate <= w.end);

      const response = await fetch("/api/v1/kepon/steps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          directionId,
          // 拼成统一格式，和 AI 生成的任务一致
          title: `${formatDateLabel(targetDate)}${slot} ${content.trim()}`,
          estimatedTime: estimatedTime.trim() || null,
          month,
          weekNumber: hit?.weekNumber ?? weekNumber,
          scheduledDate: targetDate,
        }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error || "添加失败");
      }

      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "添加失败");
    } finally {
      setSaving(false);
    }
  };

  const monthEnd = weeks[weeks.length - 1]?.end ?? `${month}-28`;

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-3 rounded-card border border-line bg-paper-soft px-3 py-3"
    >
      {/* 没指定日期时（空周）才让用户选 */}
      {!date && (
        <div>
          <label htmlFor="task-date" className="mb-1 block text-xs text-ink-muted">
            日期
          </label>
          <input
            id="task-date"
            type="date"
            value={targetDate}
            min={`${month}-01`}
            max={monthEnd}
            onChange={(e) => setTargetDate(e.target.value)}
            className="rounded-soft border border-line bg-paper px-2 py-1.5 text-small text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
          />
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        <div className="min-w-[8rem]">
          <label htmlFor="task-direction" className="mb-1 block text-xs text-ink-muted">
            方向
          </label>
          <select
            id="task-direction"
            value={directionId}
            onChange={(e) => setDirectionId(e.target.value)}
            className="w-full rounded-soft border border-line bg-paper px-2 py-1.5 text-small text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
          >
            {directions.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-[9rem]">
          <label htmlFor="task-slot" className="mb-1 block text-xs text-ink-muted">
            时间段
          </label>
          <select
            id="task-slot"
            value={slot}
            onChange={(e) => setSlot(e.target.value)}
            className="w-full rounded-soft border border-line bg-paper px-2 py-1.5 text-small text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
          >
            {SLOT_PRESETS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div className="w-24">
          <label htmlFor="task-est" className="mb-1 block text-xs text-ink-muted">
            时长
          </label>
          <input
            id="task-est"
            type="text"
            value={estimatedTime}
            onChange={(e) => setEstimatedTime(e.target.value)}
            placeholder="1小时"
            className="w-full rounded-soft border border-line bg-paper px-2 py-1.5 text-small text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
          />
        </div>
      </div>

      <div>
        <label htmlFor="task-content" className="mb-1 block text-xs text-ink-muted">
          做什么
        </label>
        <input
          id="task-content"
          type="text"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="例如：读《深度工作》第3-5章并记录要点"
          className="w-full rounded-soft border border-line bg-paper px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
          autoFocus
        />
        <p className="mt-1 text-xs text-ink-faint">
          会存成「{formatDateLabel(targetDate)}{slot} {content.trim() || "…"}」
        </p>
      </div>

      {error && (
        <p className="rounded-soft border border-line bg-paper px-3 py-2 text-small text-ink-soft">
          {error}
        </p>
      )}

      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={saving || !content.trim() || !directionId}>
          {saving ? "添加中…" : "添加"}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          取消
        </Button>
      </div>
    </form>
  );
}
