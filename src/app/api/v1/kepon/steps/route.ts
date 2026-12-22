/**
 * /api/v1/kepon/steps - NextStep CRUD
 *
 * GET    - 列出某月的任务（可选：按周过滤）
 * POST   - 创建新任务
 * PATCH  - 更新任务
 * DELETE - 删除任务
 */

import { NextRequest, NextResponse } from "next/server";
import { getRepo } from "@/repositories";
import { KeponService } from "@/services/kepon-service";
import { requireUserId } from "@/lib/session";

/**
 * GET /api/v1/kepon/steps?month=2026-10&week=2
 */
export async function GET(request: NextRequest) {
  try {
    const userId = await requireUserId();
    const repos = await getRepo();
    const keponService = new KeponService(repos, userId);

    const searchParams = request.nextUrl.searchParams;
    const month = searchParams.get("month");
    const weekStr = searchParams.get("week");

    if (!month) {
      return NextResponse.json(
        { error: "缺少 month 参数" },
        { status: 400 }
      );
    }

    /**
     * 两个分支都返回带 directionTitle 的形状。
     *
     * 之前按周过滤走的是 getWeekSteps，返回裸 NextStep ——
     * 前端要显示方向标签，拿到的是 undefined。统一取全月再按周筛，
     * 一个月的任务量（几十条）不值得为此多开一条查询路径。
     */
    const all = await keponService.getMonthStepsWithDirection(month);

    let steps = all;
    if (weekStr) {
      const week = parseInt(weekStr, 10);
      if (isNaN(week) || week < 1 || week > 5) {
        return NextResponse.json(
          { error: "week 必须是 1-5 之间的数字" },
          { status: 400 }
        );
      }
      steps = all.filter((s) => s.weekNumber === week);
    }

    return NextResponse.json({ steps, month });
  } catch (error) {
    console.error("Failed to fetch steps:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "获取任务失败" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/v1/kepon/steps
 *
 * Body: {
 *   directionId: string;
 *   title: string;
 *   estimatedTime?: string;
 *   month: string;
 *   weekNumber: number;
 *   scheduledDate?: string;
 * }
 */
export async function POST(request: NextRequest) {
  try {
    const userId = await requireUserId();
    const repos = await getRepo();
    const keponService = new KeponService(repos, userId);

    const body = await request.json();
    const { directionId, title, estimatedTime, month, weekNumber, scheduledDate } = body;

    // 验证必需字段
    if (!directionId || !title || !month || !weekNumber) {
      return NextResponse.json(
        { error: "缺少必需字段：directionId, title, month, weekNumber" },
        { status: 400 }
      );
    }

    // 验证 weekNumber
    if (weekNumber < 1 || weekNumber > 5) {
      return NextResponse.json(
        { error: "weekNumber 必须是 1-5 之间的数字" },
        { status: 400 }
      );
    }

    const step = await keponService.createStep({
      directionId,
      title,
      estimatedTime: estimatedTime || null,
      month,
      weekNumber,
      scheduledDate: scheduledDate || null,
      createdBy: "user",
    });

    return NextResponse.json({ step }, { status: 201 });
  } catch (error) {
    console.error("Failed to create step:", error);
    const message = error instanceof Error ? error.message : "创建任务失败";
    return NextResponse.json(
      { error: message },
      { status: message.includes("不存在") ? 404 : 500 }
    );
  }
}
