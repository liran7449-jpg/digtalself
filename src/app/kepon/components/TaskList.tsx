/**
 * TaskList - 任务列表
 *
 * 按**日期**聚合，而不是按方向：这一周的计划是一条时间线，
 * 用户问的是「周一要做什么」，而不是「阅读方向有哪些任务」。
 * 方向作为每条任务上的标签出现。
 */

"use client";

import { useState } from "react";
import {
  compareByScheduledTime,
  formatDateLabel,
  stripDatePrefix,
} from "@/domain/task-time";
import { AddTaskForm } from "./AddTaskForm";
import { EditTaskForm } from "./EditTaskForm";
import type { DirectionWithProgress, NextStepWithDirection } from "@/domain/kepon";

/** 空周时「添加任务」用的哨兵 key，区别于真实日期 */
const EMPTY_WEEK_KEY = "__empty__";

interface TaskListProps {
  steps: NextStepWithDirection[];
  month: string;
  weekNumber: number;
  /** 可选的方向，手动添加任务时要选一个 */
  directions: DirectionWithProgress[];
  isHistoryMonth: boolean;
  onUpdate: () => void;
}

export function TaskList({
  steps,
  month,
  weekNumber,
  directions,
  isHistoryMonth,
  onUpdate,
}: TaskListProps) {
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());
  /** 正在为哪一天添加任务 */
  const [addingDate, setAddingDate] = useState<string | null>(null);
  /** 正在编辑哪一条任务 */
  const [editingId, setEditingId] = useState<string | null>(null);

  const markPending = (id: string, pending: boolean) => {
    setPendingIds((prev) => {
      const next = new Set(prev);
      if (pending) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const handleToggle = async (stepId: string) => {
    try {
      markPending(stepId, true);
      const response = await fetch(`/api/v1/kepon/steps/${stepId}/toggle`, {
        method: "POST",
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error || "操作失败");
      }
      onUpdate();
    } catch (error) {
      alert(error instanceof Error ? error.message : "操作失败");
    } finally {
      markPending(stepId, false);
    }
  };

  const handleDelete = async (stepId: string) => {
    try {
      markPending(stepId, true);
      const response = await fetch(`/api/v1/kepon/steps/${stepId}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error || "删除失败");
      }
      onUpdate();
    } catch (error) {
      alert(error instanceof Error ? error.message : "删除失败");
    } finally {
      markPending(stepId, false);
    }
  };

  if (steps.length === 0) {
    return (
      <div className="space-y-3 rounded-card border border-dashed border-line bg-paper-soft p-10 text-center">
        <p className="text-body text-ink-soft">这一周还没有任务</p>
        <p className="text-small text-ink-muted">
          在左侧填写本月目标，点击「AI 拆解」生成任务
        </p>
        {!isHistoryMonth && directions.length > 0 && (
          <>
            {addingDate === EMPTY_WEEK_KEY ? (
              <div className="pt-1 text-left">
                <AddTaskForm
                  month={month}
                  weekNumber={weekNumber}
                  directions={directions}
                  onSuccess={() => {
                    setAddingDate(null);
                    onUpdate();
                  }}
                  onCancel={() => setAddingDate(null)}
                />
              </div>
            ) : (
              <button
                onClick={() => setAddingDate(EMPTY_WEEK_KEY)}
                className="text-small text-brand transition-colors hover:underline"
              >
                + 手动添加任务
              </button>
            )}
          </>
        )}
      </div>
    );
  }

  /**
   * 按日期分组，组内按标题里的时间段排序（「晚8:00-8:45」）。
   *
   * 没有 scheduledDate 的归到「未排期」放最后 ——
   * 手工添加的任务可能不填日期。
   */
  const byDate = new Map<string, NextStepWithDirection[]>();
  for (const step of [...steps].sort(compareByScheduledTime)) {
    const key = step.scheduledDate ?? "";
    const list = byDate.get(key);
    if (list) list.push(step);
    else byDate.set(key, [step]);
  }

  const dated = [...byDate.entries()].filter(([date]) => date !== "");
  const undated = byDate.get("") ?? [];

  return (
    <div className="space-y-6">
      {dated.map(([date, items]) => {
        const doneCount = items.filter((s) => s.done).length;

        return (
          <section key={date} className="space-y-2">
            {/* 日期头：10月19日周一 · 3 项 · 2 已完成 ———— + 添加 */}
            <header className="flex items-baseline gap-2">
              <h4 className="text-small font-medium text-ink">
                {formatDateLabel(date)}
              </h4>
              <span className="text-xs text-ink-faint">
                {items.length} 项{doneCount > 0 ? ` · ${doneCount} 已完成` : ""}
              </span>
              <div className="ml-1 h-px flex-1 bg-line" />
              {!isHistoryMonth && (
                <button
                  onClick={() => setAddingDate(addingDate === date ? null : date)}
                  className="shrink-0 rounded-soft px-1.5 text-small text-ink-muted transition-colors hover:text-ink"
                  aria-label={`在 ${formatDateLabel(date)} 添加任务`}
                  title="添加任务"
                >
                  {addingDate === date ? "取消" : "+ 添加"}
                </button>
              )}
            </header>

            <ul className="space-y-2">
              {items.map((step) => (
                <li key={step.id}>
                  {editingId === step.id ? (
                    <EditTaskForm
                      step={step}
                      month={month}
                      onSuccess={() => {
                        setEditingId(null);
                        onUpdate();
                      }}
                      onCancel={() => setEditingId(null)}
                    />
                  ) : (
                    <TaskRow
                      step={step}
                      busy={pendingIds.has(step.id)}
                      isHistoryMonth={isHistoryMonth}
                      onToggle={handleToggle}
                      onDelete={handleDelete}
                      onEdit={() => setEditingId(step.id)}
                    />
                  )}
                </li>
              ))}
            </ul>

            {addingDate === date && (
              <AddTaskForm
                date={date}
                month={month}
                weekNumber={weekNumber}
                directions={directions}
                onSuccess={() => {
                  setAddingDate(null);
                  onUpdate();
                }}
                onCancel={() => setAddingDate(null)}
              />
            )}
          </section>
        );
      })}

      {undated.length > 0 && (
        <section className="space-y-2">
          <header className="flex items-baseline gap-2">
            <h4 className="text-small font-medium text-ink-muted">未排期</h4>
            <span className="text-xs text-ink-faint">{undated.length} 项</span>
            <div className="ml-1 h-px flex-1 bg-line" />
          </header>
          <ul className="space-y-2">
            {undated.map((step) => (
              <li key={step.id}>
                {editingId === step.id ? (
                  <EditTaskForm
                    step={step}
                    month={month}
                    onSuccess={() => {
                      setEditingId(null);
                      onUpdate();
                    }}
                    onCancel={() => setEditingId(null)}
                  />
                ) : (
                  <TaskRow
                    step={step}
                    busy={pendingIds.has(step.id)}
                    isHistoryMonth={isHistoryMonth}
                    onToggle={handleToggle}
                    onDelete={handleDelete}
                    onEdit={() => setEditingId(step.id)}
                  />
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

interface TaskRowProps {
  step: NextStepWithDirection;
  busy: boolean;
  isHistoryMonth: boolean;
  onToggle: (id: string) => void;
  onDelete: (id: string) => void;
  onEdit: () => void;
}

function TaskRow({ step, busy, isHistoryMonth, onToggle, onDelete, onEdit }: TaskRowProps) {
  return (
    <div
      className={`group flex items-start gap-3 rounded-card border border-line bg-paper px-3 py-2.5 transition-colors hover:border-ink-muted ${
        step.done ? "opacity-55" : ""
      }`}
    >
      <input
        type="checkbox"
        checked={step.done}
        disabled={busy}
        onChange={() => onToggle(step.id)}
        className="mt-0.5 size-4 shrink-0 cursor-pointer rounded accent-brand"
        aria-label={step.done ? "标记为未完成" : "标记为已完成"}
      />
      <div className="min-w-0 flex-1">
        {/* 日期已在组标题上，这里只显示时间段和内容 */}
        <p className={`text-body text-ink ${step.done ? "line-through" : ""}`}>
          {stripDatePrefix(step.title)}
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-ink-muted">
          {/* 方向作为标签 —— 分组键已经是日期了 */}
          <span className="text-ink-soft">{step.directionTitle}</span>
          {step.estimatedTime && (
            <>
              <span aria-hidden>·</span>
              <span>{step.estimatedTime}</span>
            </>
          )}
          {step.createdBy === "ai" && (
            <>
              <span aria-hidden>·</span>
              <span className="text-ai">AI</span>
            </>
          )}
        </p>
      </div>
      {/*
        编辑和删除做成独立按钮，不把「点正文编辑」和勾选挤在一起 ——
        两个高频操作靠太近容易误触。
      */}
      {!isHistoryMonth && (
        <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
          <button
            onClick={onEdit}
            disabled={busy}
            className="rounded-soft px-1.5 py-0.5 text-xs text-ink-muted transition-colors hover:text-ink disabled:opacity-40"
            title="编辑任务"
            aria-label="编辑任务"
          >
            编辑
          </button>
          <button
            onClick={() => onDelete(step.id)}
            disabled={busy}
            className="rounded-soft px-1.5 py-0.5 text-ink-faint transition-colors hover:text-ink disabled:opacity-40"
            title="删除任务"
            aria-label="删除任务"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
