/**
 * MonthPlan - 本月计划组件
 *
 * 显示月份切换、周切换、任务列表
 */

"use client";

import { useState, useEffect, useCallback, useMemo, useTransition } from "react";
import { keponTimeService } from "@/services/kepon-time-service";
import { TaskList } from "./TaskList";
import type { DirectionWithProgress, NextStepWithDirection } from "@/domain/kepon";
import type { WeekDateRange } from "@/services/kepon-time-service";

interface MonthPlanProps {
  month: string;
  currentWeek: number;
  /** 手动添加任务时要选方向 */
  directions: DirectionWithProgress[];
  onMonthChange: (direction: "prev" | "next") => void;
  onWeekChange: (week: number) => void;
  /** 任务变动后通知外层刷新方向进度 */
  onStepsChange?: () => void;
}

export function MonthPlan({
  month,
  currentWeek,
  directions,
  onMonthChange,
  onWeekChange,
  onStepsChange,
}: MonthPlanProps) {
  const [steps, setSteps] = useState<NextStepWithDirection[] | null>(null);

  // 周信息是 month 的纯函数，直接算，不需要 state + effect
  const weeks: WeekDateRange[] = useMemo(
    () => keponTimeService.getAllWeeksInMonth(month),
    [month],
  );

  // pending 态交给 useTransition：详见 DirectionList 里的同名注释
  const [isPending, startTransition] = useTransition();

  const loadSteps = useCallback(() => {
    startTransition(async () => {
      try {
        const response = await fetch(`/api/v1/kepon/steps?month=${month}&week=${currentWeek}`);
        if (!response.ok) throw new Error("加载失败");
        const data = await response.json();
        setSteps(data.steps);
      } catch (error) {
        console.error("Failed to load steps:", error);
        setSteps([]);
      }
    });
  }, [month, currentWeek]);

  useEffect(() => {
    loadSteps();
  }, [loadSteps]);

  const loading = steps === null || isPending;

  const monthName = keponTimeService.formatMonth(month);
  const isHistoryMonth = keponTimeService.isHistoryMonth(month);

  return (
    <section className="space-y-6">
      {/* 标题栏 */}
      <div className="flex items-center justify-between">
        <h2 className="font-mono text-sm uppercase tracking-wide text-ink-muted">
          本月计划
        </h2>
        <div className="flex items-center gap-2">
          <button
            onClick={() => onMonthChange("prev")}
            className="w-6 h-6 flex items-center justify-center hover:bg-background rounded"
          >
            ←
          </button>
          <span className="text-sm text-ink min-w-[100px] text-center">{monthName}</span>
          <button
            onClick={() => onMonthChange("next")}
            className="w-6 h-6 flex items-center justify-center hover:bg-background rounded"
          >
            →
          </button>
        </div>
      </div>

      {/* 历史月份提示 */}
      {isHistoryMonth && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-md text-sm text-amber-800">
          📅 这是历史月份，任务为只读状态
        </div>
      )}

      {/* 周切换 */}
      <div className="flex gap-2 border-b border-line overflow-x-auto">
        {weeks.map((week) => (
          <button
            key={week.weekNumber}
            onClick={() => onWeekChange(week.weekNumber)}
            className={`flex-shrink-0 px-4 py-2 text-sm transition-colors ${
              currentWeek === week.weekNumber
                ? "border-b-2 border-brand text-brand font-medium"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            <div>第 {week.weekNumber} 周</div>
            <div className="text-xs mt-0.5">{week.label}</div>
          </button>
        ))}
      </div>

      {/* 任务列表 */}
      {loading ? (
        <div className="text-sm text-ink-muted text-center py-8">加载中...</div>
      ) : (
        <TaskList
          steps={steps ?? []}
          month={month}
          weekNumber={currentWeek}
          directions={directions}
          isHistoryMonth={isHistoryMonth}
          onUpdate={() => {
            loadSteps();
            // 任务数变了，左侧方向的进度也要跟着更新
            onStepsChange?.();
          }}
        />
      )}
    </section>
  );
}
