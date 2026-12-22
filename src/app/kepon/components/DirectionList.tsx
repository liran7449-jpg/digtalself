/**
 * DirectionList - 方向列表
 *
 * 「方向」是 Kepon 自己的概念，和 Goals 页的目标各自独立存储。
 *
 * 数据由 KeponClient 持有并下传（受控组件）：右侧手动添加任务也会
 * 改变方向的进度，两边各自拉取会导致左侧不更新。
 */

"use client";

import { useState } from "react";
import { DirectionCard } from "./DirectionCard";
import { AddDirectionForm } from "./AddDirectionForm";
import type { DirectionWithProgress } from "@/domain/kepon";

interface DirectionListProps {
  currentMonth: string;
  directions: DirectionWithProgress[] | null;
  loading: boolean;
  onChange: () => void;
}

export function DirectionList({
  currentMonth,
  directions,
  loading,
  onChange,
}: DirectionListProps) {
  const [showAddForm, setShowAddForm] = useState(false);

  return (
    <div className="space-y-4">
      {/* 标题 */}
      <div className="flex items-center justify-between">
        <h2 className="font-mono text-small uppercase tracking-wider text-ink-faint">
          所有方向
        </h2>
        <button
          onClick={() => setShowAddForm(!showAddForm)}
          className="text-small text-brand transition-colors hover:underline"
        >
          {showAddForm ? "取消" : "+ 新增方向"}
        </button>
      </div>

      {/* 新增表单在列表上方 —— 新方向也会排到列表最前面 */}
      {showAddForm && (
        <AddDirectionForm
          onSuccess={() => {
            setShowAddForm(false);
            onChange();
          }}
          onCancel={() => setShowAddForm(false)}
        />
      )}

      {loading && !directions ? (
        <p className="text-small text-ink-muted">加载中…</p>
      ) : !directions || directions.length === 0 ? (
        <p className="py-8 text-center text-small text-ink-muted">
          还没有方向，点击上方「新增方向」开始
        </p>
      ) : (
        <div className="space-y-3">
          {directions.map((direction) => (
            <DirectionCard
              key={direction.id}
              direction={direction}
              currentMonth={currentMonth}
              onUpdate={onChange}
            />
          ))}
        </div>
      )}
    </div>
  );
}
