/**
 * POST /api/v1/kepon/breakdown - AI 拆解月度目标
 *
 * 使用 DeepSeek 将月度目标拆解为可执行任务
 */

import { NextRequest, NextResponse } from "next/server";
import { getRepo } from "@/repositories";
import { aiBreakdownService } from "@/services/ai-breakdown-service";
import { keponTimeService } from "@/services/kepon-time-service";
import { requireUserId } from "@/lib/session";

/**
 * POST /api/v1/kepon/breakdown
 *
 * Body: {
 *   directionId: string;
 *   month: string;
 *   availableTime?: {
 *     weekdayEvenings?: string[];
 *     weekendMornings?: string[];
 *     weekendAfternoons?: string[];
 *   };
 * }
 *
 * Response: {
 *   steps: Array<{
 *     title: string;
 *     estimatedTime: string;
 *     weekNumber: number;
 *     scheduledDate: string;
 *     rationale: string;
 *   }>;
 *   summary: string;
 * }
 */
export async function POST(request: NextRequest) {
  try {
    const userId = await requireUserId();
    const repos = await getRepo();

    const body = await request.json();
    const { directionId, month, availableTime } = body;

    // 验证必需字段
    if (!directionId || !month) {
      return NextResponse.json(
        { error: "缺少必需字段：directionId, month" },
        { status: 400 }
      );
    }

    const direction = await repos.directions.find(directionId);
    if (!direction) {
      return NextResponse.json({ error: "方向不存在" }, { status: 404 });
    }

    // 检查是否设置了月度目标
    if (!direction.monthlyTarget) {
      return NextResponse.json(
        { error: "该目标尚未设置本月目标，请先填写本月目标" },
        { status: 400 }
      );
    }

    // 检查是否是历史月份
    if (keponTimeService.isHistoryMonth(month)) {
      return NextResponse.json(
        { error: "不能对历史月份进行 AI 拆解" },
        { status: 400 }
      );
    }

    // 获取当前周数。拆解未来月份时从第 1 周排，不用「今天」算
    const { year, month: monthNum } = keponTimeService.parseMonth(month);
    const currentWeek = keponTimeService.isCurrentMonth(month)
      ? keponTimeService.getCurrentWeek(year, monthNum, new Date().getDate())
      : 1;

    /**
     * 把本月**所有方向**的已有任务都作为上下文传给 AI，不只是当前方向的。
     *
     * 之前这里过滤成 `s.goalId === goalId`，于是拆解「运动健康」时看不到
     * 「阅读提升」已经占掉的时段，多个方向各自排进同一个周三晚 8 点。
     * 时间冲突是跨方向的，上下文也必须是跨方向的。
     */
    const existingSteps = await repos.nextSteps.listByMonth(userId, month);

    // 带上方向名，让 AI 知道哪些时段被别的方向占了
    const allDirections = await repos.directions.list();
    const titleById = Object.fromEntries(allDirections.map((d) => [d.id, d.title]));

    const result = await aiBreakdownService.breakdown({
      directionId,
      directionTitle: direction.title,
      monthlyTarget: direction.monthlyTarget,
      month,
      currentWeek,
      availableTime,
      existingSteps,
      existingStepDirectionTitles: titleById,
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error("AI breakdown failed:", error);
    return NextResponse.json(
      {
        error: error instanceof Error
          ? error.message
          : "AI 拆解失败，请稍后重试"
      },
      { status: 500 }
    );
  }
}
