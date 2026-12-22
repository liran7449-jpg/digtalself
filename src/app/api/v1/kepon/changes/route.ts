/**
 * /api/v1/kepon/changes - Change CRUD
 *
 * GET  - 列出某月的改变记录
 * POST - 创建新的改变记录
 */

import { NextRequest, NextResponse } from "next/server";
import { getRepo } from "@/repositories";
import { KeponService } from "@/services/kepon-service";
import { requireUserId } from "@/lib/session";

/**
 * GET /api/v1/kepon/changes?month=2026-10
 */
export async function GET(request: NextRequest) {
  try {
    const userId = await requireUserId();
    const repos = await getRepo();
    const keponService = new KeponService(repos, userId);

    const searchParams = request.nextUrl.searchParams;
    const month = searchParams.get("month");

    if (!month) {
      return NextResponse.json(
        { error: "缺少 month 参数" },
        { status: 400 }
      );
    }

    const changes = await keponService.getMonthChangesWithStats(month);

    return NextResponse.json({ changes, month });
  } catch (error) {
    console.error("Failed to fetch changes:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "获取改变记录失败" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/v1/kepon/changes
 *
 * Body: {
 *   title: string;
 *   description?: string;
 *   month: string;
 *   date: string;
 *   directionIds?: string[];
 *   momentIds?: string[];
 * }
 */
export async function POST(request: NextRequest) {
  try {
    const userId = await requireUserId();
    const repos = await getRepo();
    const keponService = new KeponService(repos, userId);

    const body = await request.json();
    const { title, description, month, date, directionIds, momentIds } = body;

    // 验证必需字段
    if (!title || !month || !date) {
      return NextResponse.json(
        { error: "缺少必需字段：title, month, date" },
        { status: 400 }
      );
    }

    const change = await keponService.createChange({
      title,
      description: description || null,
      month,
      date,
      directionIds,
      momentIds,
    });

    return NextResponse.json({ change }, { status: 201 });
  } catch (error) {
    console.error("Failed to create change:", error);
    const message = error instanceof Error ? error.message : "创建改变记录失败";
    return NextResponse.json(
      { error: message },
      { status: message.includes("不存在") ? 404 : 500 }
    );
  }
}
