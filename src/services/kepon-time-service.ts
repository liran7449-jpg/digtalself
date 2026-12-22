/**
 * KeponTimeService - 周计算与日期处理
 *
 * 负责：
 * - 周一到周日的周计算
 * - 月份切换
 * - 历史月份判断
 */

export interface WeekDateRange {
  weekNumber: number; // 1-5
  start: string; // "2026-10-19"
  end: string; // "2026-10-25"
  label: string; // "10月19日 - 10月25日"
  isCurrent: boolean;
}

export class KeponTimeService {
  /**
   * 获取某月某周的日期范围（周一到周日）
   *
   * 算法：
   * 1. 找到本月第一个周一
   * 2. 从第一个周一开始，每周7天
   * 3. 如果超出本月，截止到月底
   */
  getWeekDateRange(year: number, month: number, weekNumber: number): WeekDateRange {
    // 获取本月第一天
    const firstDay = new Date(year, month - 1, 1);
    const firstDayOfWeek = firstDay.getDay(); // 0=周日, 1=周一, ..., 6=周六

    // 计算第一个周一的日期
    let firstMonday: number;
    if (firstDayOfWeek === 0) {
      // 如果1号是周日，第一个周一是2号
      firstMonday = 2;
    } else if (firstDayOfWeek === 1) {
      // 如果1号是周一，就是1号
      firstMonday = 1;
    } else {
      // 否则是下一个周一
      firstMonday = 8 - firstDayOfWeek + 1;
    }

    // 计算这一周的开始和结束日期
    const startDay = firstMonday + (weekNumber - 1) * 7;
    const endDay = startDay + 6;

    // 获取月份最后一天
    const lastDayOfMonth = new Date(year, month, 0).getDate();

    // 如果超出本月，调整结束日期
    const actualEndDay = Math.min(endDay, lastDayOfMonth);

    // 格式化日期
    const startDate = `${year}-${String(month).padStart(2, "0")}-${String(startDay).padStart(2, "0")}`;
    const endDate = `${year}-${String(month).padStart(2, "0")}-${String(actualEndDay).padStart(2, "0")}`;
    const label = `${month}月${startDay}日 - ${month}月${actualEndDay}日`;

    // 判断是否是当前周
    const today = new Date();
    const todayStr = this.formatDate(today);
    const isCurrent = todayStr >= startDate && todayStr <= endDate;

    return {
      weekNumber,
      start: startDate,
      end: endDate,
      label,
      isCurrent,
    };
  }

  /**
   * 获取当前日期所在的周数（1-5）
   */
  getCurrentWeek(year: number, month: number, date: number): number {
    // 获取本月第一天
    const firstDay = new Date(year, month - 1, 1);
    const firstDayOfWeek = firstDay.getDay();

    // 计算第一个周一
    let firstMonday: number;
    if (firstDayOfWeek === 0) {
      firstMonday = 2;
    } else if (firstDayOfWeek === 1) {
      firstMonday = 1;
    } else {
      firstMonday = 8 - firstDayOfWeek + 1;
    }

    // 如果日期在第一个周一之前，算作第1周的前置部分
    if (date < firstMonday) {
      return 1;
    }

    // 计算从第一个周一开始过了多少天
    const daysFromFirstMonday = date - firstMonday;

    // 计算周数（向上取整）
    const weekNumber = Math.floor(daysFromFirstMonday / 7) + 1;

    // 限制在1-5之间
    return Math.min(Math.max(weekNumber, 1), 5);
  }

  /**
   * 获取某月有几周（4或5）
   */
  getWeeksInMonth(year: number, month: number): number {
    const lastDay = new Date(year, month, 0).getDate();
    const lastWeek = this.getCurrentWeek(year, month, lastDay);
    return lastWeek;
  }

  /**
   * 格式化月份为显示字符串
   * "2026-10" → "2026年10月"
   */
  formatMonth(month: string): string {
    const [year, m] = month.split("-");
    return `${year}年${parseInt(m, 10)}月`;
  }

  /**
   * 获取下一个月
   * "2026-10" → "2026-11"
   * "2026-12" → "2027-01"
   */
  getNextMonth(month: string): string {
    const [year, m] = month.split("-").map(Number);
    let newYear = year;
    let newMonth = m + 1;

    if (newMonth > 12) {
      newMonth = 1;
      newYear++;
    }

    return `${newYear}-${String(newMonth).padStart(2, "0")}`;
  }

  /**
   * 获取上一个月
   * "2026-10" → "2026-09"
   * "2026-01" → "2025-12"
   */
  getPrevMonth(month: string): string {
    const [year, m] = month.split("-").map(Number);
    let newYear = year;
    let newMonth = m - 1;

    if (newMonth < 1) {
      newMonth = 12;
      newYear--;
    }

    return `${newYear}-${String(newMonth).padStart(2, "0")}`;
  }

  /**
   * 获取当前月份
   * 返回 "YYYY-MM" 格式
   */
  getCurrentMonth(): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    return `${year}-${String(month).padStart(2, "0")}`;
  }

  /**
   * 判断是否是历史月份（过去的月份）
   */
  isHistoryMonth(month: string): boolean {
    const current = this.getCurrentMonth();
    return month < current;
  }

  /**
   * 判断是否是未来月份
   */
  isFutureMonth(month: string): boolean {
    const current = this.getCurrentMonth();
    return month > current;
  }

  /**
   * 判断是否是当前月份
   */
  isCurrentMonth(month: string): boolean {
    return month === this.getCurrentMonth();
  }

  /**
   * 格式化日期为 YYYY-MM-DD
   */
  formatDate(date: Date): string {
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const day = date.getDate();
    return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  /**
   * 获取今天的日期字符串
   */
  getToday(): string {
    return this.formatDate(new Date());
  }

  /**
   * 解析月份字符串为年月
   */
  parseMonth(month: string): { year: number; month: number } {
    const [year, m] = month.split("-").map(Number);
    return { year, month: m };
  }

  /**
   * 获取某月的所有周
   */
  getAllWeeksInMonth(month: string): WeekDateRange[] {
    const { year, month: m } = this.parseMonth(month);
    const weekCount = this.getWeeksInMonth(year, m);

    const weeks: WeekDateRange[] = [];
    for (let i = 1; i <= weekCount; i++) {
      weeks.push(this.getWeekDateRange(year, m, i));
    }

    return weeks;
  }
}

/**
 * 导出单例实例
 */
export const keponTimeService = new KeponTimeService();
