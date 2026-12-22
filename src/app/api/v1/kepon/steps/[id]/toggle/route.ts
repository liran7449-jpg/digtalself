/**
 * /api/v1/kepon/steps/[id]/toggle - 切换任务完成状态
 *
 * POST - 切换任务的 done 状态
 */

import { NextRequest, NextResponse } from "next/server";
import { getRepo } from "@/repositories";
import { KeponService } from "@/services/kepon-service";
import { requireUserId } from "@/lib/session";

interface RouteContext {
  params: Promise<{
    id: string;
  }>;
}

/**
 * POST /api/v1/kepon/steps/[id]/toggle
 */
export async function POST(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const userId = await requireUserId();
    const repos = await getRepo();
    const keponService = new KeponService(repos, userId);

    const { id } = await context.params;

    const step = await keponService.toggleStep(id);

    return NextResponse.json({ step });
  } catch (error) {
    console.error("Failed to toggle step:", error);
    const message = error instanceof Error ? error.message : "切换任务状态失败";
    return NextResponse.json(
      { error: message },
      { status: message.includes("不存在") ? 404 : 500 }
    );
  }
}
