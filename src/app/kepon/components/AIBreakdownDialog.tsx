/**
 * AIBreakdownDialog - AI 拆解对话框
 *
 * 流程：调用 AI → 展示结果（可逐条编辑 / 删除）→ 确认后批量保存。
 *
 * 样式沿用 design system：靛紫（ai / ai-soft / ai-border）是 AI 专属色，
 * 面板用 bg-paper + border-line，跟 AiButler 一致。不自造渐变和 emoji。
 */

"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Sparkle } from "@/components/ui/Primitives";
import { keponTimeService } from "@/services/kepon-time-service";
import { compareByScheduledTime, formatDateLabel } from "@/domain/task-time";
import type { DirectionWithProgress, AIBreakdownOutput } from "@/domain/kepon";

/** 可编辑的任务草稿。AI 给的结果进来后，用户保存前都在这个结构里改。 */
interface DraftStep {
  /** 本地标识，仅用于 React key 和编辑定位 —— 还没入库，没有真实 id */
  key: string;
  title: string;
  estimatedTime: string;
  weekNumber: number;
  scheduledDate: string;
  rationale?: string;
}

interface AIBreakdownDialogProps {
  direction: DirectionWithProgress;
  month: string;
  onClose: () => void;
  onSuccess: () => void;
}

export function AIBreakdownDialog({ direction, month, onClose, onSuccess }: AIBreakdownDialogProps) {
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<DraftStep[] | null>(null);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** 本月可选的周，供编辑时切换 */
  const weeks = useMemo(() => keponTimeService.getAllWeeksInMonth(month), [month]);

  const handleBreakdown = async () => {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch("/api/v1/kepon/breakdown", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ directionId: direction.id, month }),
      });

      const data = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(data?.error || "AI 拆解失败");
      }

      const result = data as AIBreakdownOutput;
      setSummary(result.summary);
      setDrafts(
        result.steps.map((s, i) => ({
          key: `${i}-${s.scheduledDate}-${s.title.slice(0, 8)}`,
          title: s.title,
          estimatedTime: s.estimatedTime,
          weekNumber: s.weekNumber,
          scheduledDate: s.scheduledDate,
          rationale: s.rationale,
        })),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI 拆解失败");
    } finally {
      setLoading(false);
    }
  };

  const updateDraft = (key: string, patch: Partial<DraftStep>) => {
    setDrafts((prev) =>
      prev?.map((d) => (d.key === key ? { ...d, ...patch } : d)) ?? null,
    );
  };

  const removeDraft = (key: string) => {
    setDrafts((prev) => prev?.filter((d) => d.key !== key) ?? null);
    if (editingKey === key) setEditingKey(null);
  };

  const handleSave = async () => {
    if (!drafts || drafts.length === 0) return;

    try {
      setSaving(true);
      setError(null);

      const response = await fetch("/api/v1/kepon/steps/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          directionId: direction.id,
          month,
          steps: drafts.map(({ title, estimatedTime, weekNumber, scheduledDate }) => ({
            title,
            estimatedTime,
            weekNumber,
            scheduledDate,
          })),
        }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error || "保存失败");
      }

      onSuccess();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  /**
   * 按时间排序展示：先日期，同一天按标题里的时间段。
   *
   * AI 返回的顺序不保证有序，而用户是按时间读这份清单的。
   */
  const sorted = useMemo(() => {
    if (!drafts) return null;
    return [...drafts].sort(compareByScheduledTime);
  }, [drafts]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/20 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-breakdown-title"
    >
      <div className="flex max-h-[85dvh] w-full max-w-2xl flex-col overflow-hidden rounded-sheet border border-line bg-paper shadow-[0_24px_60px_-28px_rgba(15,23,42,0.35)]">
        {/* 头部 */}
        <header className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkle className="size-4 text-ai" />
              <h2 id="ai-breakdown-title" className="text-body font-medium text-ink">
                AI 拆解
              </h2>
            </div>
            <p className="mt-1 truncate text-small text-ink-muted">
              {direction.title} · {direction.monthlyTarget}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="关闭"
            className="shrink-0 text-ink-muted transition-colors hover:text-ink"
          >
            ✕
          </button>
        </header>

        {/* 内容 */}
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {!sorted ? (
            <div className="space-y-4">
              <p className="text-body text-ink-soft">
                AI 会结合你的可用时间和已有安排，把本月目标拆成具体到天的任务。
                生成后可以逐条修改或删除，确认无误再保存。
              </p>

              {error && (
                <p className="whitespace-pre-line rounded-soft border border-line bg-paper-soft px-3 py-2 text-small text-ink-soft">
                  {error}
                </p>
              )}

              <Button variant="ai" onClick={handleBreakdown} disabled={loading}>
                {loading ? "AI 正在拆解…" : "开始拆解"}
              </Button>
            </div>
          ) : (
            <div className="space-y-5">
              {summary && (
                <div className="rounded-card border border-ai-border bg-ai-soft px-4 py-3">
                  <p className="whitespace-pre-line text-small leading-relaxed text-ink-soft">
                    {summary}
                  </p>
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <h3 className="font-mono text-small uppercase tracking-wider text-ink-faint">
                    {sorted.length} 个任务 · 按时间排序
                  </h3>
                  <span className="text-xs text-ink-faint">点任意一条可修改</span>
                </div>

                {sorted.length === 0 ? (
                  <p className="rounded-card border border-dashed border-line bg-paper-soft px-4 py-6 text-center text-small text-ink-muted">
                    任务都被删掉了。关闭后可以重新拆解。
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {sorted.map((step) => (
                      <li key={step.key}>
                        {editingKey === step.key ? (
                          <DraftEditor
                            step={step}
                            weeks={weeks}
                            month={month}
                            onChange={(patch) => updateDraft(step.key, patch)}
                            onDone={() => setEditingKey(null)}
                          />
                        ) : (
                          <div className="group flex items-start gap-3 rounded-card border border-line bg-paper-soft px-3 py-2.5">
                            <button
                              onClick={() => setEditingKey(step.key)}
                              className="min-w-0 flex-1 text-left"
                            >
                              <p className="text-body text-ink">{step.title}</p>
                              <p className="mt-1 text-xs text-ink-muted">
                                {formatDateLabel(step.scheduledDate)} · 第{step.weekNumber}周
                                {step.estimatedTime ? ` · ${step.estimatedTime}` : ""}
                              </p>
                              {step.rationale && (
                                <p className="mt-1.5 text-xs text-ink-faint">{step.rationale}</p>
                              )}
                            </button>
                            <button
                              onClick={() => removeDraft(step.key)}
                              aria-label="移除这个任务"
                              title="移除"
                              className="shrink-0 text-ink-faint opacity-0 transition-all hover:text-red-600 focus-visible:opacity-100 group-hover:opacity-100"
                            >
                              ✕
                            </button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {error && (
                <p className="whitespace-pre-line rounded-soft border border-line bg-paper-soft px-3 py-2 text-small text-ink-soft">
                  {error}
                </p>
              )}
            </div>
          )}
        </div>

        {/* 底部操作 */}
        {sorted && (
          <footer className="flex items-center justify-between gap-2 border-t border-line px-6 py-4">
            <button
              onClick={handleBreakdown}
              disabled={loading || saving}
              className="text-small text-ink-muted transition-colors hover:text-ink disabled:opacity-40"
            >
              {loading ? "重新拆解中…" : "重新拆解"}
            </button>
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" onClick={onClose}>
                取消
              </Button>
              <Button
                variant="ai"
                size="sm"
                onClick={handleSave}
                disabled={saving || sorted.length === 0}
              >
                {saving ? "保存中…" : `保存 ${sorted.length} 个任务`}
              </Button>
            </div>
          </footer>
        )}
      </div>
    </div>
  );
}

/** 单条任务的编辑态 */
function DraftEditor({
  step,
  weeks,
  month,
  onChange,
  onDone,
}: {
  step: DraftStep;
  weeks: { weekNumber: number; start: string; end: string; label: string }[];
  month: string;
  onChange: (patch: Partial<DraftStep>) => void;
  onDone: () => void;
}) {
  /**
   * 改日期时自动把 weekNumber 对上。
   *
   * 两者不一致会让任务显示在错误的周里 —— weekNumber 决定它归到哪个
   * tab 下，scheduledDate 只是显示。让用户手动维护这个对应关系不现实。
   */
  const handleDateChange = (date: string) => {
    const hit = weeks.find((w) => date >= w.start && date <= w.end);
    onChange(hit ? { scheduledDate: date, weekNumber: hit.weekNumber } : { scheduledDate: date });
  };

  const monthStart = `${month}-01`;
  const monthEnd = weeks[weeks.length - 1]?.end ?? `${month}-28`;

  return (
    <div className="space-y-3 rounded-card border border-ai-border bg-paper px-3 py-3">
      <div>
        <label htmlFor={`t-${step.key}`} className="mb-1 block text-xs text-ink-muted">
          任务内容
        </label>
        <textarea
          id={`t-${step.key}`}
          value={step.title}
          onChange={(e) => onChange({ title: e.target.value })}
          rows={2}
          autoFocus
          className="w-full resize-none rounded-soft border border-line bg-paper px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-ai/20"
        />
        <p className="mt-1 text-xs text-ink-faint">
          建议保留日期和时间段，例如「10月19日周一晚8:00-8:45 选书并制定阅读清单」
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <div>
          <label htmlFor={`d-${step.key}`} className="mb-1 block text-xs text-ink-muted">
            日期
          </label>
          <input
            id={`d-${step.key}`}
            type="date"
            value={step.scheduledDate}
            min={monthStart}
            max={monthEnd}
            onChange={(e) => handleDateChange(e.target.value)}
            className="rounded-soft border border-line bg-paper px-2 py-1.5 text-small text-ink focus:outline-none focus:ring-2 focus:ring-ai/20"
          />
        </div>

        <div>
          <label htmlFor={`e-${step.key}`} className="mb-1 block text-xs text-ink-muted">
            预计时长
          </label>
          <input
            id={`e-${step.key}`}
            type="text"
            value={step.estimatedTime}
            onChange={(e) => onChange({ estimatedTime: e.target.value })}
            placeholder="45分钟"
            className="w-24 rounded-soft border border-line bg-paper px-2 py-1.5 text-small text-ink focus:outline-none focus:ring-2 focus:ring-ai/20"
          />
        </div>

        <div>
          <span className="mb-1 block text-xs text-ink-muted">所属周</span>
          <span className="inline-block rounded-soft bg-paper-soft px-2 py-1.5 text-small text-ink-muted">
            第 {step.weekNumber} 周（按日期自动）
          </span>
        </div>
      </div>

      <div className="flex justify-end">
        <Button variant="secondary" size="sm" onClick={onDone}>
          完成
        </Button>
      </div>
    </div>
  );
}


