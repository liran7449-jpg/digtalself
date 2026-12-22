/**
 * EditTaskForm - 行内编辑已保存的任务
 *
 * AI 生成的内容不是定稿，用户要能改措辞、挪时间、调时长。
 *
 * 标题在库里存的是完整格式（「10月19日周一晚8:00-8:45 做什么」），
 * 但编辑时只让改**时间段之后的内容**和时间段本身 —— 日期前缀由
 * scheduledDate 推导出来重新拼好。让用户手输整串日期容易写出
 * 和 scheduledDate 矛盾的标题，那会让排序和跨方向避冲突失准。
 */

"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { formatDateLabel, splitTitle } from "@/domain/task-time";
import { keponTimeService } from "@/services/kepon-time-service";
import type { NextStepWithDirection } from "@/domain/kepon";

interface EditTaskFormProps {
  step: NextStepWithDirection;
  month: string;
  onSuccess: () => void;
  onCancel: () => void;
}

export function EditTaskForm({ step, month, onSuccess, onCancel }: EditTaskFormProps) {
  const parsed = splitTitle(step.title);

  const [slot, setSlot] = useState(parsed.slot);
  const [content, setContent] = useState(parsed.content);
  const [estimatedTime, setEstimatedTime] = useState(step.estimatedTime ?? "");
  const [date, setDate] = useState(step.scheduledDate ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const weeks = keponTimeService.getAllWeeksInMonth(month);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;

    try {
      setSaving(true);
      setError(null);

      // 日期变了就重算所属周，否则周 tab 和日期会对不上
      const hit = date ? weeks.find((w) => date >= w.start && date <= w.end) : null;

      // 重新拼完整标题：日期前缀来自 date，不信任用户手输
      const prefix = date ? formatDateLabel(date) : "";
      const title = `${prefix}${slot.trim()} ${content.trim()}`.trim();

      const response = await fetch(`/api/v1/kepon/steps/${step.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          estimatedTime: estimatedTime.trim() || null,
          ...(date ? { scheduledDate: date } : {}),
          ...(hit ? { weekNumber: hit.weekNumber } : {}),
        }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error || "保存失败");
      }

      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const monthEnd = weeks[weeks.length - 1]?.end ?? `${month}-28`;

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-3 rounded-card border border-ai-border bg-paper px-3 py-3"
    >
      <div>
        <label htmlFor={`c-${step.id}`} className="mb-1 block text-xs text-ink-muted">
          做什么
        </label>
        <textarea
          id={`c-${step.id}`}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={2}
          autoFocus
          className="w-full resize-none rounded-soft border border-line bg-paper px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
        />
      </div>

      <div className="flex flex-wrap gap-3">
        <div>
          <label htmlFor={`s-${step.id}`} className="mb-1 block text-xs text-ink-muted">
            时间段
          </label>
          <input
            id={`s-${step.id}`}
            type="text"
            value={slot}
            onChange={(e) => setSlot(e.target.value)}
            placeholder="晚8:00-8:45"
            className="w-32 rounded-soft border border-line bg-paper px-2 py-1.5 text-small text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
          />
        </div>

        {step.scheduledDate && (
          <div>
            <label htmlFor={`d-${step.id}`} className="mb-1 block text-xs text-ink-muted">
              日期
            </label>
            <input
              id={`d-${step.id}`}
              type="date"
              value={date}
              min={`${month}-01`}
              max={monthEnd}
              onChange={(e) => setDate(e.target.value)}
              className="rounded-soft border border-line bg-paper px-2 py-1.5 text-small text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
          </div>
        )}

        <div className="w-24">
          <label htmlFor={`e-${step.id}`} className="mb-1 block text-xs text-ink-muted">
            时长
          </label>
          <input
            id={`e-${step.id}`}
            type="text"
            value={estimatedTime}
            onChange={(e) => setEstimatedTime(e.target.value)}
            placeholder="45分钟"
            className="w-full rounded-soft border border-line bg-paper px-2 py-1.5 text-small text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
          />
        </div>
      </div>

      {error && (
        <p className="rounded-soft border border-line bg-paper-soft px-3 py-2 text-small text-ink-soft">
          {error}
        </p>
      )}

      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={saving || !content.trim()}>
          {saving ? "保存中…" : "保存"}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          取消
        </Button>
      </div>
    </form>
  );
}
