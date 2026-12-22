/**
 * /api/v1/kepon/directions - 方向列表与创建
 *
 * GET  - 列出方向，带本月进度
 * POST - 新建方向
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getRepo } from "@/repositories";
import { KeponService } from "@/services/kepon-service";
import { requireUserId } from "@/lib/session";

/** GET /api/v1/kepon/directions?month=2026-10 */
export async function GET(request: NextRequest) {
  try {
    const userId = await requireUserId();
    const repos = await getRepo();
    const keponService = new KeponService(repos, userId);

    const month = request.nextUrl.searchParams.get("month") ?? undefined;
    const directions = await keponService.getDirections(month);

    return NextResponse.json({ directions });
  } catch (error) {
    console.error("Failed to fetch directions:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "获取方向失败" },
      { status: 500 },
    );
  }
}

const createSchema = z
  .object({
    title: z.string().trim().min(1, "方向名称不能为空").max(200),
    description: z.string().trim().max(2000).nullable().optional(),
    monthlyTarget: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

/** POST /api/v1/kepon/directions */
export async function POST(request: NextRequest) {
  try {
    const userId = await requireUserId();
    const repos = await getRepo();
    const keponService = new KeponService(repos, userId);

    const parsed = createSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "输入不合法" },
        { status: 400 },
      );
    }

    const direction = await keponService.createDirection(parsed.data);
    return NextResponse.json({ direction }, { status: 201 });
  } catch (error) {
    console.error("Failed to create direction:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "创建方向失败" },
      { status: 500 },
    );
  }
}
