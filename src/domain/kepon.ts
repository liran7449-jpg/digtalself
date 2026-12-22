/**
 * Kepon Domain Models
 *
 * Kepon: 月度目标管理与 AI 拆解系统
 */

/**
 * NextStep: 可执行任务
 * 从月度目标拆解而来，具体到天、时间段和预估时间
 */
export interface NextStep {
  id: string;
  userId: string;
  directionId: string;
  title: string; // "周一晚8:00-8:30 读《深度工作》第3章"
  estimatedTime: string | null; // "30分钟"
  month: string; // "2026-10"
  weekNumber: number; // 1-5
  scheduledDate: string | null; // "2026-10-21"
  done: boolean;
  completedAt: Date | null;
  createdBy: "user" | "ai";
  aiContext?: object; // AI 拆解时的上下文
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Change: 本月已经发生的改变
 * 记录真实成果和进展，不只是任务完成数量
 */
export interface Change {
  id: string;
  userId: string;
  title: string; // "读完了《深度工作》并写了3000字笔记"
  description: string | null;
  month: string; // "2026-10"
  date: string; // "2026-10-15"
  createdAt: Date;
  updatedAt: Date;
}

/**
 * ChangeWithStats: 带统计信息的 Change
 */
export interface ChangeWithStats extends Change {
  directionCount: number; // 关联的方向数量
  momentCount: number; // 关联的 Moment 数量
  directions?: Array<{ id: string; title: string }>;
  moments?: Array<{ id: string; content: string }>;
}

/**
 * NextStepWithDirection: 带方向名的 NextStep，列表展示用
 */
export interface NextStepWithDirection extends NextStep {
  directionTitle: string;
}

/**
 * Direction: Kepon 的「方向」—— 持续投入的领域。
 *
 * 跟 Goals 页的 Goal 是两回事，各自独立存储：
 * Goal 是「要达成的事」，有状态机和里程碑；
 * Direction 是「持续投入的领域」，只关心本月目标和任务编排。
 */
export interface Direction {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  monthlyTarget: string | null;
  sortOrder: number;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

/** 带本月进度的方向，Kepon 列表用 */
export interface DirectionWithProgress extends Direction {
  progress: {
    total: number; // 本月总任务数
    completed: number;
  };
}

/**
 * MonthStats: 月度统计
 */
export interface MonthStats {
  month: string; // "2026-10"
  totalSteps: number;
  completedSteps: number;
  totalChanges: number;
  activeDirections: number;
  completionRate: number; // 0-100
}

/**
 * WeekDateRange: 周日期范围
 */
export interface WeekDateRange {
  weekNumber: number; // 1-5
  start: string; // "2026-10-19"
  end: string; // "2026-10-25"
  label: string; // "10月19日 - 10月25日"
  isCurrent: boolean; // 是否是当前周
}

/**
 * AI 拆解输入
 */
export interface AIBreakdownInput {
  directionId: string;
  directionTitle: string;
  monthlyTarget: string;
  month: string; // "2026-10"
  currentWeek: number;
  availableTime?: {
    weekdayEvenings?: string[]; // ["20:00-22:00"]
    weekendMornings?: string[]; // ["09:00-12:00"]
    weekendAfternoons?: string[]; // ["14:00-17:00"]
  };
  /**
   * 本月**所有方向**的已有任务，用于避免时间冲突。
   *
   * 必须是跨方向的全量：时间冲突发生在方向之间（两个方向都排周三晚 8 点），
   * 只传当前方向的任务等于看不见真正的占用情况。
   */
  existingSteps?: NextStep[];
  /** directionId → 方向名，让 AI 能说出「这个时段被阅读提升占了」 */
  existingStepDirectionTitles?: Record<string, string>;
}

/**
 * AI 拆解输出
 */
export interface AIBreakdownOutput {
  steps: Array<{
    title: string;
    estimatedTime: string;
    weekNumber: number;
    scheduledDate: string;
    rationale: string; // AI 解释为什么这样安排
  }>;
  summary: string; // 整体安排说明
}
