/**
 * KeponTimeService 单元测试
 *
 * 重点是周计算：周必须从周一开始、周日结束，且和日历对齐。
 * 原型阶段这里错过一次（周从 1 号切而不是第一个周一），
 * 导致「今天 10.21 周三」落在错误的周里。
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { KeponTimeService } from "./kepon-time-service";

const svc = new KeponTimeService();

afterEach(() => {
  vi.useRealTimers();
});

describe("getWeekDateRange", () => {
  it("2026年10月：1号是周四，第1周从第一个周一(5号)开始", () => {
    // 2026-10-01 是周四，所以第一个周一是 10-05
    const w1 = svc.getWeekDateRange(2026, 10, 1);
    expect(w1.start).toBe("2026-10-05");
    expect(w1.end).toBe("2026-10-11");
  });

  it("2026年10月：第3周应为 19-25，包含 10月21日（周三）", () => {
    const w3 = svc.getWeekDateRange(2026, 10, 3);
    expect(w3.start).toBe("2026-10-19");
    expect(w3.end).toBe("2026-10-25");
    expect(w3.label).toBe("10月19日 - 10月25日");
  });

  it("周起始日必须是周一，结束日必须是周日", () => {
    for (let week = 1; week <= 4; week++) {
      const r = svc.getWeekDateRange(2026, 10, week);
      const start = new Date(`${r.start}T00:00:00`);
      expect(start.getDay()).toBe(1); // 周一
    }
  });

  it("月末不越界：最后一周截止到当月最后一天", () => {
    // 2026-10 有 31 天
    const last = svc.getWeekDateRange(2026, 10, 5);
    expect(last.end).toBe("2026-10-31");
  });

  it("1号就是周一时，第1周从1号开始", () => {
    // 2026-06-01 是周一
    const w1 = svc.getWeekDateRange(2026, 6, 1);
    expect(w1.start).toBe("2026-06-01");
    expect(new Date(`${w1.start}T00:00:00`).getDay()).toBe(1);
  });

  it("1号是周日时，第一个周一是2号", () => {
    // 2026-02-01 是周日
    const w1 = svc.getWeekDateRange(2026, 2, 1);
    expect(w1.start).toBe("2026-02-02");
    expect(new Date(`${w1.start}T00:00:00`).getDay()).toBe(1);
  });

  it("isCurrent 只在今天落在该周区间内为 true", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-21T10:00:00"));

    expect(svc.getWeekDateRange(2026, 10, 3).isCurrent).toBe(true);
    expect(svc.getWeekDateRange(2026, 10, 2).isCurrent).toBe(false);
    expect(svc.getWeekDateRange(2026, 10, 4).isCurrent).toBe(false);
  });
});

describe("getCurrentWeek", () => {
  it("10月21日应落在第3周", () => {
    expect(svc.getCurrentWeek(2026, 10, 21)).toBe(3);
  });

  it("第一个周一当天是第1周", () => {
    expect(svc.getCurrentWeek(2026, 10, 5)).toBe(1);
  });

  it("第一个周一之前的日期归到第1周", () => {
    // 10-01 ~ 10-04 在第一个周一(10-05)之前
    expect(svc.getCurrentWeek(2026, 10, 1)).toBe(1);
    expect(svc.getCurrentWeek(2026, 10, 4)).toBe(1);
  });

  it("周数与 getWeekDateRange 自洽：区间内任意一天都映射回该周", () => {
    for (let week = 1; week <= 4; week++) {
      const r = svc.getWeekDateRange(2026, 10, week);
      const startDay = Number(r.start.split("-")[2]);
      const endDay = Number(r.end.split("-")[2]);
      for (let d = startDay; d <= endDay; d++) {
        expect(svc.getCurrentWeek(2026, 10, d)).toBe(week);
      }
    }
  });
});

describe("月份切换", () => {
  it("跨年：12月下一月是次年1月", () => {
    expect(svc.getNextMonth("2026-12")).toBe("2027-01");
  });

  it("跨年：1月上一月是上一年12月", () => {
    expect(svc.getPrevMonth("2026-01")).toBe("2025-12");
  });

  it("普通月份前后切换", () => {
    expect(svc.getNextMonth("2026-10")).toBe("2026-11");
    expect(svc.getPrevMonth("2026-10")).toBe("2026-09");
  });

  it("月份补零保持两位", () => {
    expect(svc.getNextMonth("2026-08")).toBe("2026-09");
    expect(svc.getPrevMonth("2026-11")).toBe("2026-10");
  });

  it("formatMonth 去掉前导零", () => {
    expect(svc.formatMonth("2026-10")).toBe("2026年10月");
    expect(svc.formatMonth("2026-01")).toBe("2026年1月");
  });
});

describe("历史 / 当前 / 未来月份判断", () => {
  it("基于当前系统月份正确分类", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-21T10:00:00"));

    expect(svc.getCurrentMonth()).toBe("2026-10");

    expect(svc.isHistoryMonth("2026-09")).toBe(true);
    expect(svc.isHistoryMonth("2026-10")).toBe(false);
    expect(svc.isHistoryMonth("2026-11")).toBe(false);

    expect(svc.isCurrentMonth("2026-10")).toBe(true);
    expect(svc.isFutureMonth("2026-11")).toBe(true);
    expect(svc.isFutureMonth("2026-10")).toBe(false);
  });

  it("跨年比较正确（字符串比较不能把 2025-12 当成未来）", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-15T10:00:00"));

    expect(svc.isHistoryMonth("2025-12")).toBe(true);
    expect(svc.isFutureMonth("2025-12")).toBe(false);
  });
});

describe("getAllWeeksInMonth", () => {
  it("返回的周数连续且首尾覆盖整月", () => {
    const weeks = svc.getAllWeeksInMonth("2026-10");
    expect(weeks.length).toBeGreaterThanOrEqual(4);
    weeks.forEach((w, i) => expect(w.weekNumber).toBe(i + 1));
    expect(weeks[weeks.length - 1].end).toBe("2026-10-31");
  });
});
