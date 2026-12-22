/**
 * KeponToday - Today 左栏里「本月方向」今天的任务
 *
 * 跟上面的 Timeline（plan_items）分开成两个区块，不混在一个列表里：
 * 两者的数据模型和行为都不同（Timeline 有优先级、carry-over、
 * Kepon 任务归属某个方向和某一周），混起来会让删除、顺延这些操作
 * 行为不一致。标题点明来源，并给一条回 Kepon 的路。
 *
 * 当天没有任务时整块不渲染 —— 左栏是「参照」，不该有空占位。
 */

"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Label } from "@/components/ui/Primitives";
import { stripDatePrefix } from "@/domain/task-time";
import type { NextStepWithDirection } from "@/domain/kepon";
import { toggleKeponStep } from "./actions";

export function KeponToday({ steps }: { steps: NextStepWithDirection[] }) {
  // 空状态不渲染：没有方向、或今天没排任务，这块就不存在
  if (steps.length === 0) return null;

  const doneCount = steps.filter((s) => s.done).length;

  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <Label>本月方向</Label>
        <span className="text-xs text-ink-faint">
          {doneCount}/{steps.length}
        </span>
      </div>

      <ul className="space-y-1.5">
        {steps.map((step) => (
          <StepRow key={step.id} step={step} />
        ))}
      </ul>

      <Link
        href="/kepon"
        className="inline-block text-xs text-ink-muted transition-colors hover:text-ink"
      >
        去 Kepon 看本周 →
      </Link>
    </section>
  );
}

function StepRow({ step }: { step: NextStepWithDirection }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  /**
   * 乐观更新：勾选要立刻有反馈，等 server action 往返会有明显延迟。
   * 失败时回滚并显示原因。
   */
  const [optimisticDone, setOptimisticDone] = useState<boolean | null>(null);
  const done = optimisticDone ?? step.done;

  const handleToggle = () => {
    setError(null);
    setOptimisticDone(!done);

    startTransition(async () => {
      const result = await toggleKeponStep(step.id);
      if (!result.ok) {
        setOptimisticDone(null); // 回滚
        setError(result.error);
      } else {
        // 服务端已 revalidate，交还给 props
        setOptimisticDone(null);
      }
    });
  };

  return (
    <li>
      <label
        className={`flex cursor-pointer items-start gap-2.5 rounded-soft px-1 py-1 transition-colors hover:bg-paper-raised ${
          done ? "opacity-55" : ""
        }`}
      >
        <input
          type="checkbox"
          checked={done}
          disabled={pending}
          onChange={handleToggle}
          className="mt-0.5 size-4 shrink-0 cursor-pointer rounded accent-brand"
        />
        <span className="min-w-0 flex-1">
          <span className={`block text-small text-ink ${done ? "line-through" : ""}`}>
            {stripDatePrefix(step.title)}
          </span>
          <span className="mt-0.5 block text-xs text-ink-muted">
            {step.directionTitle}
            {step.estimatedTime ? ` · ${step.estimatedTime}` : ""}
          </span>
        </span>
      </label>

      {error && (
        <p className="mt-1 pl-7 text-xs text-ink-soft">{error}</p>
      )}
    </li>
  );
}
