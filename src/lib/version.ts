/**
 * 应用版本号。
 *
 * 用于更新公告：用户的 lastSeenVersion < APP_VERSION 时显示弹窗。
 * 有新功能上线时手动递增版本号（如 1.1.0 → 1.2.0）。
 */
export const APP_VERSION = "1.3.0";

/**
 * 更新公告内容。
 *
 * 键是版本号，值是该版本的公告内容。
 * 显示时取 APP_VERSION 对应的公告。
 */
export const CHANGELOG: Record<
  string,
  {
    title: string;
    description: string;
    highlights: string[];
    cta?: { label: string; href: string };
  }
> = {
  "1.3.0": {
    title: "Kepon — 每天往前一小步",
    description: "写下这个月想往哪里走，剩下的，交给每一天。",
    highlights: [
      "定下本月方向，AI 帮你拆成每天能做的事",
      "今天的任务会出现在 Today，做完就勾掉",
      "记下这个月真正发生的改变",
    ],
    cta: { label: "去 Kepon 看看", href: "/kepon" },
  },
  "1.2.0": {
    title: "AI Butler — 陪你回顾和整理",
    description: "点击右上角 ✦ 按钮，AI 能看到你的记录和目标，陪你回顾、整理、聊聊。",
    highlights: [
      "AI 能看到你最近的 Moment、目标和心情",
      "问问「这周我过得怎么样」或「最近离哪个目标更近了」",
      "对话会保存，随时能翻回去看",
    ],
  },
  "1.1.0": {
    title: "Goals — 让成长看得见",
    description: "现在你可以在 Me 管理自己的方向和目标，记录时关联目标，积累成长证据。",
    highlights: [
      "在 Me 管理你的方向和目标",
      "记录时关联目标，积累成长证据",
      "看看你在每个方向上走了多远",
    ],
    cta: { label: "去 Me 看看", href: "/me" },
  },
};
