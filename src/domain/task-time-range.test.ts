import { describe, expect, it } from "vitest";
import { slotFromRange, rangeFromSlot, formatDuration, startMinutesOf } from "./task-time";

describe("slotFromRange", () => {
  it("拼出带时段词的时间段", () => {
    expect(slotFromRange(20 * 60, 21 * 60)).toBe("晚20:00-21:00");
    expect(slotFromRange(9 * 60, 10 * 60 + 30)).toBe("上午9:00-10:30");
    expect(slotFromRange(14 * 60, 15 * 60 + 30)).toBe("下午14:00-15:30");
  });
  it("结束不晚于开始时返回空串", () => {
    expect(slotFromRange(20 * 60, 20 * 60)).toBe("");
    expect(slotFromRange(20 * 60, 19 * 60)).toBe("");
  });
  it("拼出来的时间段能被排序逻辑正确识别", () => {
    expect(startMinutesOf(slotFromRange(20 * 60, 21 * 60))).toBe(20 * 60);
  });
});

describe("rangeFromSlot", () => {
  it("还原已存的时间段，兼容 12 小时制写法", () => {
    expect(rangeFromSlot("晚8:00-9:00")).toEqual({ start: 20 * 60, end: 21 * 60 });
    expect(rangeFromSlot("上午9:00-10:30")).toEqual({ start: 9 * 60, end: 10 * 60 + 30 });
  });
  it("新格式（时段词 + 24 小时制）原样还原", () => {
    const slot = slotFromRange(20 * 60, 21 * 60 + 15);
    expect(rangeFromSlot(slot)).toEqual({ start: 20 * 60, end: 21 * 60 + 15 });
  });
  it("认不出时返回 null", () => {
    expect(rangeFromSlot("随时")).toBeNull();
  });
});

describe("formatDuration", () => {
  it("按小时分钟显示", () => {
    expect(formatDuration(45)).toBe("45 分钟");
    expect(formatDuration(60)).toBe("1 小时");
    expect(formatDuration(90)).toBe("1 小时 30 分");
    expect(formatDuration(0)).toBe("");
  });
});
