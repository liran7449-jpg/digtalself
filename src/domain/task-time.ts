/**
 * 任务标题里的时间解析。
 *
 * Kepon 的任务标题统一格式是
 * 「10月19日周一晚8:00-8:45 选书并制定阅读清单：…」，
 * 时间信息写在标题里（而不是独立字段），因为用户要能直接读懂、
 * 也能在编辑时自由调整措辞。
 *
 * 排序需要从这段文字里还原出开始时间，所以解析逻辑集中在这里 ——
 * 之前它在 AIBreakdownDialog / TaskList / ai-breakdown-service
 * 三处各有一份拷贝，改一处漏两处。
 */

/** 中文星期，索引对应 Date.getDay() */
const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"] as const;

/**
 * 从标题里取开始时间，换算成当天的分钟数。
 *
 * 取第一个 `H:MM`，并在它前面出现「晚 / 夜 / 下午」时按 12 小时制补正
 * （「晚8:00」= 20:00）。解析不出来返回 24*60，排到当天最后，
 * 这样格式不规范的任务不会插到正常任务中间。
 */
export function startMinutesOf(title: string): number {
  const match = title.match(/(\d{1,2}):(\d{2})/);
  if (!match) return 24 * 60;

  let hour = Number(match[1]);
  const minute = Number(match[2]);

  // 「晚8:00」要变成 20:00，但「晚20:00」已经是 24 小时制，不能再加
  const prefix = title.slice(0, match.index ?? 0);
  if (/[晚夜]|下午/.test(prefix) && hour < 12) hour += 12;

  return hour * 60 + minute;
}

/**
 * 按时间先后比较两个任务：先日期，同一天再比标题里的开始时间。
 *
 * 传给 Array.prototype.sort 用。
 */
export function compareByScheduledTime(
  a: { scheduledDate?: string | null; title: string },
  b: { scheduledDate?: string | null; title: string },
): number {
  const da = a.scheduledDate ?? "";
  const db = b.scheduledDate ?? "";
  if (da !== db) return da < db ? -1 : 1;
  return startMinutesOf(a.title) - startMinutesOf(b.title);
}

/** "2026-10-19" → "10月19日周一" */
export function formatDateLabel(date: string): string {
  const [, month, day] = date.split("-").map(Number);
  const weekday = WEEKDAYS[new Date(`${date}T00:00:00`).getDay()] ?? "";
  return `${month}月${day}日${weekday}`;
}

/**
 * 去掉标题开头的日期部分，只留时间段和内容。
 *
 * 标题存的是完整格式「10月19日周一晚8:00-8:45 选书…」，
 * 因为它要能独立被读懂（导出、搜索、AI 上下文都用得到）。
 * 但在按日期分组的列表里，日期已经写在组标题上了，
 * 每条再重复一遍是噪音 —— 这里只负责显示层的裁剪。
 *
 * 「10月19日周一晚8:00-8:45 选书」→「晚8:00-8:45 选书」
 * 匹配不到日期前缀就原样返回（手工添加的标题可能不带日期）。
 */
/**
 * 把标题拆成「时间段」和「内容」，供行内编辑用。
 *
 * 「10月19日周一晚8:00-8:45 选书并制定清单」
 *   → { slot: "晚8:00-8:45", content: "选书并制定清单" }
 *
 * 日期前缀直接丢掉 —— 它由 scheduledDate 推导，不该让用户手输
 * （手输容易和 scheduledDate 矛盾，排序就乱了）。
 * 认不出时间段时 slot 为空，整句都当内容，用户可以自己补。
 */
export function splitTitle(title: string): { slot: string; content: string } {
  const withoutDate = stripDatePrefix(title);

  /**
   * 时段词（上午/下午/晚…）+ 时间，或纯时间区间。
   * 时间可以是区间（8:00-8:45）也可以是单点（8:00）。
   */
  const match = withoutDate.match(
    /^\s*((?:上午|下午|中午|早上|晚上|晚|夜)?\s*\d{1,2}:\d{2}(?:\s*[-–~至]\s*\d{1,2}:\d{2})?)\s*/,
  );

  if (!match) {
    return { slot: "", content: withoutDate.trim() };
  }

  return {
    slot: match[1].replace(/\s+/g, ""),
    content: withoutDate.slice(match[0].length).trim(),
  };
}

export function stripDatePrefix(title: string): string {
  /**
   * 三种前缀都要剥，因为 AI 的输出并不总是严格守格式：
   *   「10月19日周一晚8:00-8:45 …」完整格式
   *   「10月19日晚8:00-8:45 …」  缺星期
   *   「周一晚8:00-8:45 …」      只有星期（实测 AI 会这么写）
   * 单独的「周X」也要剥 —— 日期已在组标题上，星期是重复信息。
   */
  const stripped = title.replace(
    /^\s*(?:\d{1,2}\s*月\s*\d{1,2}\s*日\s*)?(?:周[一二三四五六日天]\s*)?/,
    "",
  );
  // 全被剥掉说明标题只有日期，那就保留原文
  return stripped.trim() || title;
}

/** 时段词：小时数小于 12 时才加，避免出现「晚20:00」 */
function periodWord(hour: number): string {
  if (hour >= 12) return hour < 18 ? "下午" : "晚";
  return hour < 6 ? "凌晨" : "上午";
}

function hhmm(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}:${String(m).padStart(2, "0")}`;
}

/**
 * 把「开始、结束」的分钟数拼成标题里的时间段：「晚8:00-9:00」。
 * 结束不晚于开始时返回空串（调用方提示用户）。
 */
export function slotFromRange(startMin: number, endMin: number): string {
  if (endMin <= startMin) return "";
  return `${periodWord(Math.floor(startMin / 60))}${hhmm(startMin)}-${hhmm(endMin)}`;
}

/** 「HH:MM」→ 分钟数；不合法返回 null */
export function parseHHMM(value: string): number | null {
  const m = value.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/**
 * 从已存的时间段文本还原出开始、结束分钟，给时间选择器回填。
 * 认不出时返回 null，调用方退回文本输入。
 */
export function rangeFromSlot(slot: string): { start: number; end: number } | null {
  const m = slot.match(/(\d{1,2}):(\d{2})(?:\s*[-–~至]\s*(\d{1,2}):(\d{2}))?/);
  if (!m) return null;
  let startH = Number(m[1]);
  const startM = Number(m[2]);
  if (/[晚夜]|下午/.test(slot.slice(0, m.index ?? 0)) && startH < 12) startH += 12;
  const start = startH * 60 + startM;
  if (!m[3]) return { start, end: start };
  let endH = Number(m[3]);
  if (endH < startH) endH += 12;
  return { start, end: endH * 60 + Number(m[4]) };
}

/** 时长的可读形式：「45 分钟」「1 小时」「1 小时 30 分」 */
export function formatDuration(min: number): string {
  if (min <= 0) return "";
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m} 分钟`;
  if (m === 0) return `${h} 小时`;
  return `${h} 小时 ${m} 分`;
}
