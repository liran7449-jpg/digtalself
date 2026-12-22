/**
 * 任务标题时间解析的单元测试。
 *
 * 这个函数决定任务在列表里的先后顺序，而它要从自由文本里猜时间 ——
 * 12 小时制补正（「晚8:00」= 20:00）是最容易出错的地方。
 */

import { describe, it, expect } from "vitest";
import {
  startMinutesOf,
  compareByScheduledTime,
  formatDateLabel,
  stripDatePrefix,
  splitTitle,
} from "./task-time";

describe("startMinutesOf", () => {
  it("解析 24 小时制", () => {
    expect(startMinutesOf("10月19日周一 9:00-10:30 读书")).toBe(9 * 60);
    expect(startMinutesOf("10月19日周一 14:30-16:00 写作")).toBe(14 * 60 + 30);
  });

  it("「晚」前缀按 12 小时制补正", () => {
    expect(startMinutesOf("10月19日周一晚8:00-8:45 选书")).toBe(20 * 60);
    expect(startMinutesOf("10月19日周一晚9:30-10:00 复盘")).toBe(21 * 60 + 30);
  });

  it("「下午」前缀按 12 小时制补正", () => {
    expect(startMinutesOf("10月24日周六下午2:00-3:30 整理笔记")).toBe(14 * 60);
  });

  it("已是 24 小时制时不重复补正", () => {
    // 「晚20:00」不能变成 32:00
    expect(startMinutesOf("10月19日周一晚20:00-21:00 读书")).toBe(20 * 60);
    expect(startMinutesOf("10月19日下午14:00-15:00 写作")).toBe(14 * 60);
  });

  it("「上午」不补正", () => {
    expect(startMinutesOf("10月24日周六上午9:00-10:30 读《深度工作》")).toBe(9 * 60);
  });

  it("时间出现在「晚」之后但被内容里的数字干扰时，取第一个时间", () => {
    expect(startMinutesOf("10月19日周一晚8:00-8:45 读第3-5章")).toBe(20 * 60);
  });

  it("解析不出时间就排到当天最后", () => {
    expect(startMinutesOf("读书")).toBe(24 * 60);
    expect(startMinutesOf("10月19日周一 读书")).toBe(24 * 60);
  });
});

describe("compareByScheduledTime", () => {
  const step = (scheduledDate: string, title: string) => ({ scheduledDate, title });

  it("先按日期排", () => {
    const list = [
      step("2026-10-21", "10月21日周三晚8:00-9:00 B"),
      step("2026-10-19", "10月19日周一晚8:00-9:00 A"),
    ];
    const sorted = [...list].sort(compareByScheduledTime);
    expect(sorted.map((s) => s.scheduledDate)).toEqual(["2026-10-19", "2026-10-21"]);
  });

  it("同一天按标题里的开始时间排", () => {
    const list = [
      step("2026-10-24", "10月24日周六晚8:00-9:00 晚上"),
      step("2026-10-24", "10月24日周六上午9:00-10:30 上午"),
      step("2026-10-24", "10月24日周六下午2:00-3:00 下午"),
    ];
    const sorted = [...list].sort(compareByScheduledTime);
    expect(sorted.map((s) => s.title.slice(-2))).toEqual(["上午", "下午", "晚上"]);
  });

  it("缺日期的排在最前（空字符串最小），不会抛错", () => {
    const list = [
      step("2026-10-19", "10月19日周一晚8:00 A"),
      { scheduledDate: null, title: "没有日期" },
    ];
    expect(() => [...list].sort(compareByScheduledTime)).not.toThrow();
  });
});

describe("formatDateLabel", () => {
  it("带出正确的星期", () => {
    // 2026-10-19 是周一，10-24 是周六
    expect(formatDateLabel("2026-10-19")).toBe("10月19日周一");
    expect(formatDateLabel("2026-10-24")).toBe("10月24日周六");
    expect(formatDateLabel("2026-10-25")).toBe("10月25日周日");
  });

  it("去掉前导零", () => {
    expect(formatDateLabel("2026-01-05")).toBe("1月5日周一");
  });
});

describe("stripDatePrefix", () => {
  it("去掉「M月D日周X」前缀，保留时段和内容", () => {
    expect(stripDatePrefix("10月19日周一晚8:00-8:45 选书并制定阅读清单")).toBe(
      "晚8:00-8:45 选书并制定阅读清单",
    );
    expect(stripDatePrefix("10月24日周六上午9:00-10:30 读《深度工作》")).toBe(
      "上午9:00-10:30 读《深度工作》",
    );
  });

  it("没有星期也能剥掉", () => {
    expect(stripDatePrefix("10月19日晚8:00-8:45 选书")).toBe("晚8:00-8:45 选书");
  });

  it("带空格的写法也能剥掉", () => {
    expect(stripDatePrefix("10月19日 周一 晚8:00-8:45 选书")).toBe("晚8:00-8:45 选书");
  });

  it("「周日」和「周天」都认", () => {
    expect(stripDatePrefix("10月25日周日上午9:00 复盘")).toBe("上午9:00 复盘");
    expect(stripDatePrefix("10月25日周天上午9:00 复盘")).toBe("上午9:00 复盘");
  });

  it("只有星期没有日期时也剥掉（AI 实际会这么写）", () => {
    expect(stripDatePrefix("周一晚8:00-8:45 阅读《产品思维》第1-2章")).toBe(
      "晚8:00-8:45 阅读《产品思维》第1-2章",
    );
    expect(stripDatePrefix("周三晚8:00-8:30 拆解1个AI产品")).toBe(
      "晚8:00-8:30 拆解1个AI产品",
    );
  });

  it("没有日期前缀时原样返回", () => {
    expect(stripDatePrefix("晚8:00-8:45 选书")).toBe("晚8:00-8:45 选书");
    expect(stripDatePrefix("读《深度工作》第3章")).toBe("读《深度工作》第3章");
  });

  it("标题只有日期时保留原文，不返回空串", () => {
    expect(stripDatePrefix("10月19日周一")).toBe("10月19日周一");
  });

  it("不会误伤内容里的「月/日」字样", () => {
    expect(stripDatePrefix("10月19日周一晚8:00 读《三体》第3日章节")).toBe(
      "晚8:00 读《三体》第3日章节",
    );
  });
});

describe("splitTitle", () => {
  it("拆出时间段和内容，丢掉日期前缀", () => {
    expect(splitTitle("10月19日周一晚8:00-8:45 选书并制定阅读清单")).toEqual({
      slot: "晚8:00-8:45",
      content: "选书并制定阅读清单",
    });
  });

  it("上午 / 下午都认", () => {
    expect(splitTitle("10月24日周六上午9:00-10:30 读《深度工作》")).toEqual({
      slot: "上午9:00-10:30",
      content: "读《深度工作》",
    });
    expect(splitTitle("10月24日下午2:00-3:30 整理笔记")).toEqual({
      slot: "下午2:00-3:30",
      content: "整理笔记",
    });
  });

  it("只有星期前缀时也能拆", () => {
    expect(splitTitle("周三晚8:00-8:30 拆解1个AI产品")).toEqual({
      slot: "晚8:00-8:30",
      content: "拆解1个AI产品",
    });
  });

  it("单点时间（无区间）也能拆", () => {
    expect(splitTitle("10月19日周一晚8:00 读书")).toEqual({
      slot: "晚8:00",
      content: "读书",
    });
  });

  it("24 小时制无时段词也能拆", () => {
    expect(splitTitle("10月19日 20:00-21:00 读书")).toEqual({
      slot: "20:00-21:00",
      content: "读书",
    });
  });

  it("认不出时间段时整句当内容", () => {
    expect(splitTitle("读《深度工作》第3章")).toEqual({
      slot: "",
      content: "读《深度工作》第3章",
    });
  });

  it("内容里有时间不会被误当成时间段", () => {
    // 开头没有时间，所以 slot 为空，整句保留
    expect(splitTitle("提前30分钟到场，9:00 开始")).toEqual({
      slot: "",
      content: "提前30分钟到场，9:00 开始",
    });
  });
});
