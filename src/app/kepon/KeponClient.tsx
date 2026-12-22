/**
 * Kepon 的客户端内容。
 *
 * 跟 page.tsx 分开：AppShell 是 async 服务端组件（要读 session / 用户），
 * 不能被 "use client" 文件渲染。所以 page.tsx 负责服务端外壳，
 * 交互状态全在这里。
 */

"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { DirectionList } from "./components/DirectionList";
import { MonthPlan } from "./components/MonthPlan";
import { MonthChanges } from "./components/MonthChanges";
import { keponTimeService } from "@/services/kepon-time-service";
import type { DirectionWithProgress } from "@/domain/kepon";

/**
 * 当前月份 + 今天所在的周，一次算好。
 *
 * 用惰性初始值而不是 useEffect：后者会先渲染一帧空状态再 setState，
 * 既多一次渲染，也让首帧闪一下「加载中」。
 */
function getInitialPosition(): { month: string; week: number } {
  const month = keponTimeService.getCurrentMonth();
  const { year, month: m } = keponTimeService.parseMonth(month);
  const week = keponTimeService.getCurrentWeek(year, m, new Date().getDate());
  return { month, week };
}

export function KeponClient() {
  const [position, setPosition] = useState(getInitialPosition);
  const { month: currentMonth, week: currentWeek } = position;

  const handleMonthChange = (direction: "prev" | "next") => {
    const month = direction === "prev"
      ? keponTimeService.getPrevMonth(currentMonth)
      : keponTimeService.getNextMonth(currentMonth);

    // 切换月份后默认回到第一周
    setPosition({ month, week: 1 });
  };

  const handleWeekChange = (week: number) => {
    setPosition((prev) => ({ ...prev, week }));
  };

  /**
   * 方向列表提到这一层，因为两边都要用：
   * 左侧渲染方向卡片，右侧手动添加任务时要选方向。
   * 各自拉一次会导致添加任务后左侧进度不更新。
   */
  const [directions, setDirections] = useState<DirectionWithProgress[] | null>(null);
  const [isPending, startTransition] = useTransition();

  const loadDirections = useCallback(() => {
    startTransition(async () => {
      try {
        const response = await fetch(`/api/v1/kepon/directions?month=${currentMonth}`);
        if (!response.ok) throw new Error("加载失败");
        const data = await response.json();
        setDirections(data.directions);
      } catch (error) {
        console.error("Failed to load directions:", error);
        setDirections([]);
      }
    });
  }, [currentMonth]);

  useEffect(() => {
    loadDirections();
  }, [loadDirections]);

  return (
    <div className="space-y-10 lg:grid lg:grid-cols-[320px_minmax(0,1fr)] lg:gap-10 lg:space-y-0">
      {/* 左侧：方向与本月目标 */}
      <aside className="space-y-8">
        <div className="space-y-2">
          <h1 className="font-display text-heading text-ink">Kepon</h1>
          <p className="text-body text-ink-soft">
            你定义方向，AI 帮你拆解成每天可执行的事。
          </p>
        </div>

        <DirectionList
          currentMonth={currentMonth}
          directions={directions}
          loading={directions === null || isPending}
          onChange={loadDirections}
        />
      </aside>

      {/* 右侧：本月计划 + 改变 */}
      <main className="min-w-0 space-y-16">
        <MonthPlan
          month={currentMonth}
          currentWeek={currentWeek}
          directions={directions ?? []}
          onMonthChange={handleMonthChange}
          onWeekChange={handleWeekChange}
          onStepsChange={loadDirections}
        />

        <MonthChanges month={currentMonth} />
      </main>
    </div>
  );
}
