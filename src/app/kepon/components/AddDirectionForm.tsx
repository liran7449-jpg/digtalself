/**
 * AddDirectionForm - 新增方向表单
 */

"use client";

import { useState } from "react";

interface AddDirectionFormProps {
  onSuccess: () => void;
  onCancel: () => void;
}

export function AddDirectionForm({ onSuccess, onCancel }: AddDirectionFormProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    try {
      setSaving(true);
      const response = await fetch("/api/v1/kepon/directions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          ...(description.trim() ? { description: description.trim() } : {}),
        }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error || "创建失败");
      }

      onSuccess();
    } catch (error) {
      alert(error instanceof Error ? error.message : "创建失败");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="p-4 border border-line rounded-lg bg-background space-y-3">
      <div>
        <label className="block text-xs text-ink-muted mb-1">方向名称</label>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="例如：阅读提升"
          className="w-full px-3 py-2 text-sm border border-line rounded-md focus:outline-none focus:ring-2 focus:ring-brand"
          autoFocus
        />
      </div>

      <div>
        <label className="block text-xs text-ink-muted mb-1">描述（可选）</label>
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="例如：提升认知，拓展视野"
          className="w-full px-3 py-2 text-sm border border-line rounded-md focus:outline-none focus:ring-2 focus:ring-brand"
        />
      </div>

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={saving || !title.trim()}
          className="flex-1 px-3 py-2 text-sm bg-brand text-white rounded-md hover:bg-brand-dark disabled:opacity-50"
        >
          {saving ? "创建中..." : "添加"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-3 py-2 text-sm border border-line rounded-md hover:bg-background"
        >
          取消
        </button>
      </div>
    </form>
  );
}
