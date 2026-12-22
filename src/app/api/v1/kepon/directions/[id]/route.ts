/**
 * /api/v1/kepon/directions/[id] - 单个方向
 *
 * PATCH  - 改名 / 改描述 / 改本月目标
 * DELETE - 删除方向（级联删它名下的任务，不碰 Moment，也不影响 Goals 页）
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getRepo } from "@/repositories";
import { KeponService } from "@/services/kepon-service";
import { requireUserId } from "@/lib/session";

interface RouteContext {
  params: Promise<{ id: string }>;
}

const patchSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    monthlyTarget: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const userId = await requireUserId();
    const repos = await getRepo();
    const keponService = new KeponService(repos, userId);

    const { id } = await context.params;
    const parsed = patchSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "输入不合法" },
        { status: 400 },
      );
    }

    const direction = await keponService.updateDirection(id, parsed.data);
    return NextResponse.json({ direction });
  } catch (error) {
    const message = error instanceof Error ? error.message : "更新方向失败";
    return NextResponse.json(
      { error: message },
      { status: message.includes("不存在") ? 404 : 500 },
    );
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const userId = await requireUserId();
    const repos = await getRepo();
    const keponService = new KeponService(repos, userId);

    const { id } = await context.params;
    await keponService.deleteDirection(id);

    return NextResponse.json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "删除方向失败";
    return NextResponse.json(
      { error: message },
      { status: message.includes("不存在") ? 404 : 500 },
    );
  }
}
