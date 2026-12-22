/**
 * MonthChanges - 本月已经发生的改变
 *
 * 记录真实成果，而不只是任务完成数量
 */

"use client";

import { useState, useEffect, useCallback, useTransition } from "react";
import { keponTimeService } from "@/services/kepon-time-service";
import type { ChangeWithStats } from "@/domain/kepon";

interface MonthChangesProps {
  month: string;
}

export function MonthChanges({ month }: MonthChangesProps) {
  const [changes, setChanges] = useState<ChangeWithStats[] | null>(null);
  const [showForm, setShowForm] = useState(false);

  // pending 态交给 useTransition：详见 GoalList 里的同名注释
  const [isPending, startTransition] = useTransition();

  const loadChanges = useCallback(() => {
    startTransition(async () => {
      try {
        const response = await fetch(`/api/v1/kepon/changes?month=${month}`);
        if (!response.ok) throw new Error("加载失败");
        const data = await response.json();
        setChanges(data.changes);
      } catch (error) {
        console.error("Failed to load changes:", error);
        setChanges([]);
      }
    });
  }, [month]);

  useEffect(() => {
    loadChanges();
  }, [loadChanges]);

  const loading = changes === null || isPending;

  const handleDelete = async (changeId: string) => {
    if (!confirm("确定要删除这条改变记录吗？")) return;

    try {
      const response = await fetch(`/api/v1/kepon/changes/${changeId}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "删除失败");
      }
      loadChanges();
    } catch (error) {
      alert(error instanceof Error ? error.message : "删除失败");
    }
  };

  return (
    <section className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="font-mono text-sm uppercase tracking-wide text-ink-muted">
          本月已经发生的改变
        </h2>
        {!showForm && (
          <button
            onClick={() => setShowForm(true)}
            className="text-sm text-brand hover:underline"
          >
            + 记录改变
          </button>
        )}
      </div>

      <p className="text-sm text-ink-soft">
        记录真实成果和重要进展，而不只是任务完成数量。
      </p>

      {showForm && (
        <AddChangeForm
          month={month}
          onSuccess={() => {
            setShowForm(false);
            loadChanges();
          }}
          onCancel={() => setShowForm(false)}
        />
      )}

      {loading ? (
        <div className="text-sm text-ink-muted">加载中...</div>
      ) : !changes || changes.length === 0 ? (
        <p className="text-sm italic text-ink-muted">
          本月还没有记录改变。继续推进计划，改变会自然发生。
        </p>
      ) : (
        <div className="space-y-3">
          {changes.map((change) => (
            <div
              key={change.id}
              className="group rounded-lg border border-line bg-paper p-5"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <h3 className="font-medium text-ink">{change.title}</h3>
                  {change.description && (
                    <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                      {change.description}
                    </p>
                  )}
                </div>
                <button
                  onClick={() => handleDelete(change.id)}
                  className="text-ink-muted opacity-0 transition-opacity hover:text-red-600 group-hover:opacity-100"
                  title="删除"
                  aria-label="删除改变记录"
                >
                  ×
                </button>
              </div>
              <div className="mt-4 flex items-center gap-4 text-xs text-ink-muted">
                {change.momentCount > 0 && <span>{change.momentCount} 条相关记录</span>}
                {change.directionCount > 0 && <span>{change.directionCount} 个关联方向</span>}
                <span className="ml-auto">{change.date}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

interface AddChangeFormProps {
  month: string;
  onSuccess: () => void;
  onCancel: () => void;
}

function AddChangeForm({ month, onSuccess, onCancel }: AddChangeFormProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    try {
      setSaving(true);

      // 当前月用今天，其他月份用该月 1 号
      const date = keponTimeService.isCurrentMonth(month)
        ? keponTimeService.getToday()
        : `${month}-01`;

      const response = await fetch("/api/v1/kepon/changes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || null,
          month,
          date,
        }),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "创建失败");
      }

      onSuccess();
    } catch (error) {
      alert(error instanceof Error ? error.message : "创建失败");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-3 rounded-lg border border-line bg-background p-4"
    >
      <div>
        <label htmlFor="change-title" className="mb-1 block text-xs text-ink-muted">
          发生了什么改变？
        </label>
        <input
          id="change-title"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="例如：读完了《深度工作》并写了笔记"
          className="w-full rounded-md border border-line px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
          autoFocus
        />
      </div>

      <div>
        <label htmlFor="change-desc" className="mb-1 block text-xs text-ink-muted">
          详细描述（可选）
        </label>
        <textarea
          id="change-desc"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="记录这个改变的细节和你的感受..."
          rows={3}
          className="w-full resize-none rounded-md border border-line px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
        />
      </div>

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={saving || !title.trim()}
          className="flex-1 rounded-md bg-brand px-3 py-2 text-sm text-white hover:bg-brand-dark disabled:opacity-50"
        >
          {saving ? "记录中..." : "记录"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md border border-line px-3 py-2 text-sm hover:bg-paper"
        >
          取消
        </button>
      </div>
    </form>
  );
}
