import { describe, it, expect } from "vitest";
import { toDayKey, naturalDayKey, formatClock, timeOfDay, greeting } from "./day-key";

/**
 * 这些断言在任意服务器时区下都应成立：2026-12-23 04:46 UTC = 北京时间当天 12:46。
 * 若函数仍读服务器本地时区，在 UTC 机器上会得到 04:46 / morning。
 */
const NOON_BJ = new Date("2026-12-23T04:46:00Z");
/** 北京时间 2026-12-24 02:30（凌晨 4 点边界之前，应归前一天）。 */
const AFTER_MIDNIGHT_BJ = new Date("2026-12-23T18:30:00Z");
/** 北京时间 2026-12-23 23:30，应算 night。 */
const LATE_NIGHT_BJ = new Date("2026-12-23T15:30:00Z");

describe("北京时间，不依赖服务器时区", () => {
  it("formatClock 显示北京时间", () => {
    expect(formatClock(NOON_BJ)).toBe("12:46");
  });

  it("naturalDayKey 是北京时间的自然日", () => {
    expect(naturalDayKey(NOON_BJ)).toBe("2026-12-23");
    expect(naturalDayKey(AFTER_MIDNIGHT_BJ)).toBe("2026-12-24");
  });

  it("toDayKey 按北京时间、凌晨 4 点前归前一天", () => {
    expect(toDayKey(NOON_BJ)).toBe("2026-12-23");
    expect(toDayKey(AFTER_MIDNIGHT_BJ)).toBe("2026-12-23");
  });

  it("timeOfDay / greeting 按北京时间", () => {
    expect(timeOfDay(NOON_BJ)).toBe("afternoon");
    expect(greeting(NOON_BJ)).toBe("Good afternoon.");
    expect(timeOfDay(LATE_NIGHT_BJ)).toBe("night");
    expect(greeting(LATE_NIGHT_BJ)).toBe("Still up.");
  });
});
