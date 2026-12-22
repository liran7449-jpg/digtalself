/**
 * POST /api/v1/kepon/steps/batch - 批量创建任务
 *
 * 用于 AI 拆解后批量保存任务
 */

import { NextRequest, NextResponse } from "next/server";
import { getRepo } from "@/repositories";
import { KeponService } from "@/services/kepon-service";
import { requireUserId } from "@/lib/session";

/**
 * POST /api/v1/kepon/steps/batch
 *
 * Body: {
 *   directionId: string;
 *   month: string;
 *   steps: Array<{
 *     title: string;
 *     estimatedTime: string;
 *     weekNumber: number;
 *     scheduledDate: string;
 *   }>;
 * }
 */
export async function POST(request: NextRequest) {
  try {
    const userId = await requireUserId();
    const repos = await getRepo();
    const keponService = new KeponService(repos, userId);

    const body = await request.json();
    const { directionId, month, steps } = body;

    // 验证必需字段
    if (!directionId || !month || !Array.isArray(steps)) {
      return NextResponse.json(
        { error: "缺少必需字段：directionId, month, steps" },
        { status: 400 }
      );
    }

    // 验证 steps 数量
    if (steps.length === 0) {
      return NextResponse.json(
        { error: "至少需要一个任务" },
        { status: 400 }
      );
    }

    if (steps.length > 50) {
      return NextResponse.json(
        { error: "一次最多创建 50 个任务" },
        { status: 400 }
      );
    }

    // 批量创建任务
    const createdSteps = await keponService.createSteps(
      steps.map(step => ({
        directionId,
        title: step.title,
        estimatedTime: step.estimatedTime,
        month,
        weekNumber: step.weekNumber,
        scheduledDate: step.scheduledDate,
      }))
    );

    return NextResponse.json({
      steps: createdSteps,
      count: createdSteps.length,
    }, { status: 201 });
  } catch (error) {
    console.error("Batch create steps failed:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "批量创建任务失败" },
      { status: 500 }
    );
  }
}
