/**
 * DirectionCard - 方向卡片
 *
 * 显示方向名、本月目标、进度；支持编辑本月目标、AI 拆解、删除。
 * 「方向」独立于 Goals 页的目标，删除它不影响那边。
 */

"use client";

import { useState } from "react";
import { Sparkle } from "@/components/ui/Primitives";
import type { DirectionWithProgress } from "@/domain/kepon";
import { AIBreakdownDialog } from "./AIBreakdownDialog";

interface DirectionCardProps {
  direction: DirectionWithProgress;
  currentMonth: string;
  onUpdate: () => void;
}

export function DirectionCard({ direction, currentMonth, onUpdate }: DirectionCardProps) {
  const [editingTarget, setEditingTarget] = useState(false);
  const [targetValue, setTargetValue] = useState(direction.monthlyTarget || "");
  const [saving, setSaving] = useState(false);
  const [showAIDialog, setShowAIDialog] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  /**
   * 删除方向。
   *
   * 用卡片内的轻提示做二次确认，不用 window.confirm ——
   * 后者是阻塞式系统弹窗，跟整个产品的克制气质不搭。
   */
  const handleDelete = async () => {
    try {
      setDeleting(true);
      const response = await fetch(`/api/v1/kepon/directions/${direction.id}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error || "删除失败");
      }
      onUpdate();
    } catch (error) {
      setDeleting(false);
      setConfirmingDelete(false);
      setErrorMessage(error instanceof Error ? error.message : "删除失败");
    }
  };

  const handleSaveTarget = async () => {
    if (!targetValue.trim()) return;

    try {
      setSaving(true);
      const response = await fetch(`/api/v1/kepon/directions/${direction.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ monthlyTarget: targetValue.trim() }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error || "保存失败");
      }

      setEditingTarget(false);
      setErrorMessage(null);
      onUpdate();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSaveTarget();
    } else if (e.key === "Escape") {
      setEditingTarget(false);
      setTargetValue(direction.monthlyTarget || "");
    }
  };

  const completionRate = direction.progress.total > 0
    ? Math.round((direction.progress.completed / direction.progress.total) * 100)
    : 0;

  return (
    <>
      <div
        className={`group relative rounded-card border border-line bg-paper p-4 transition-colors hover:border-ink-muted ${
          deleting ? "opacity-50" : ""
        }`}
      >
        <div className="space-y-3">
          {/* 标题行：标题在左，AI 拆解 + 删除在右上 */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="font-medium text-ink">{direction.title}</h3>
              {direction.description && (
                <p className="mt-1 text-small text-ink-soft">{direction.description}</p>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {/* AI 拆解：靛紫是 AI 专属色，不另造渐变 */}
              {direction.monthlyTarget && (
                <button
                  onClick={() => setShowAIDialog(true)}
                  disabled={deleting}
                  className="flex items-center gap-1 rounded-soft px-2 py-1 text-small text-ai transition-colors hover:bg-ai-soft disabled:opacity-40"
                  title="用 AI 拆解本月目标"
                >
                  <Sparkle className="size-3.5" />
                  AI 拆解
                </button>
              )}

              <button
                onClick={() => setConfirmingDelete(true)}
                disabled={deleting}
                aria-label={`删除方向「${direction.title}」`}
                title="删除方向"
                className="rounded-soft px-1.5 py-1 text-ink-faint opacity-0 transition-all hover:text-ink focus-visible:opacity-100 group-hover:opacity-100 disabled:opacity-40"
              >
                ✕
              </button>
            </div>
          </div>

          {/* 删除确认：卡片内轻提示，不用阻塞式系统弹窗 */}
          {confirmingDelete && (
            <div className="space-y-2 rounded-card border border-line bg-paper-soft px-3 py-2.5">
              <p className="text-small text-ink">
                删除「{direction.title}」？
              </p>
              <p className="text-xs text-ink-muted">
                {direction.progress.total > 0
                  ? `本月 ${direction.progress.total} 个任务会一起删掉。`
                  : "这个方向下还没有任务。"}
                你的 Moment 记录和 Goals 页的目标都不受影响。
              </p>
              <div className="flex gap-2 pt-0.5">
                <button
                  onClick={handleDelete}
                  disabled={deleting}
                  className="rounded-soft px-2.5 py-1 text-small text-red-700 transition-colors hover:bg-red-50 disabled:opacity-40"
                >
                  {deleting ? "删除中…" : "删除"}
                </button>
                <button
                  onClick={() => setConfirmingDelete(false)}
                  disabled={deleting}
                  className="rounded-soft px-2.5 py-1 text-small text-ink-muted transition-colors hover:text-ink disabled:opacity-40"
                >
                  取消
                </button>
              </div>
            </div>
          )}

          {errorMessage && (
            <p className="rounded-soft border border-line bg-paper-soft px-3 py-2 text-small text-ink-soft">
              {errorMessage}
            </p>
          )}

          {/* 月度目标 */}
          <div className="space-y-2">
            <label className="text-xs text-ink-muted">本月目标</label>
            {editingTarget ? (
              <div className="space-y-2">
                <input
                  type="text"
                  value={targetValue}
                  onChange={(e) => setTargetValue(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="例如：本月读完3本书"
                  className="w-full rounded-soft border border-line bg-paper px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
                  autoFocus
                />
                <div className="flex gap-2">
                  <button
                    onClick={handleSaveTarget}
                    disabled={saving || !targetValue.trim()}
                    className="rounded-soft bg-brand px-3 py-1 text-small text-on-brand transition-colors hover:bg-brand-hover disabled:opacity-40"
                  >
                    {saving ? "保存中…" : "保存"}
                  </button>
                  <button
                    onClick={() => {
                      setEditingTarget(false);
                      setTargetValue(direction.monthlyTarget || "");
                    }}
                    className="rounded-soft px-3 py-1 text-small text-ink-muted transition-colors hover:text-ink"
                  >
                    取消
                  </button>
                </div>
              </div>
            ) : direction.monthlyTarget ? (
              <div className="group/target">
                <p className="text-body text-ink">{direction.monthlyTarget}</p>
                <button
                  onClick={() => setEditingTarget(true)}
                  className="mt-1 text-xs text-ink-muted opacity-0 transition-opacity hover:text-ink group-hover/target:opacity-100"
                >
                  编辑
                </button>
              </div>
            ) : (
              <button
                onClick={() => setEditingTarget(true)}
                className="text-small text-brand transition-colors hover:underline"
              >
                + 填写本月目标
              </button>
            )}
          </div>

          {/* 进度条 */}
          {direction.progress.total > 0 && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-ink-muted">
                <span>本月进度</span>
                <span>
                  {direction.progress.completed} / {direction.progress.total} ({completionRate}%)
                </span>
              </div>
              <div className="h-1 overflow-hidden rounded-full bg-paper-sunken">
                <div
                  className="h-full bg-brand transition-all duration-300"
                  style={{ width: `${completionRate}%` }}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* AI 拆解对话框 */}
      {showAIDialog && (
        <AIBreakdownDialog
          direction={direction}
          month={currentMonth}
          onClose={() => setShowAIDialog(false)}
          onSuccess={onUpdate}
        />
      )}
    </>
  );
}
