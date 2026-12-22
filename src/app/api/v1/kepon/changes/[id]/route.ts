/**
 * /api/v1/kepon/changes/[id] - 单个 Change 操作
 *
 * PATCH  - 更新改变记录
 * DELETE - 删除改变记录
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getRepo } from "@/repositories";
import { KeponService } from "@/services/kepon-service";
import { requireUserId } from "@/lib/session";

interface RouteContext {
  params: Promise<{
    id: string;
  }>;
}

/** strict：同 steps/[id]，不允许通过这个接口改 userId 等字段。 */
const patchSchema = z
  .object({
    title: z.string().trim().min(1).max(500).optional(),
    description: z.string().trim().max(5000).nullable().optional(),
  })
  .strict();

/**
 * PATCH /api/v1/kepon/changes/[id]
 *
 * Body: {
 *   title?: string;
 *   description?: string;
 * }
 */
export async function PATCH(
  request: NextRequest,
  context: RouteContext
) {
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

    const change = await keponService.updateChange(id, parsed.data);

    return NextResponse.json({ change });
  } catch (error) {
    console.error("Failed to update change:", error);
    const message = error instanceof Error ? error.message : "更新改变记录失败";
    return NextResponse.json(
      { error: message },
      { status: message.includes("不存在") ? 404 : 500 }
    );
  }
}

/**
 * DELETE /api/v1/kepon/changes/[id]
 */
export async function DELETE(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const userId = await requireUserId();
    const repos = await getRepo();
    const keponService = new KeponService(repos, userId);

    const { id } = await context.params;

    await keponService.deleteChange(id);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to delete change:", error);
    const message = error instanceof Error ? error.message : "删除改变记录失败";
    return NextResponse.json(
      { error: message },
      { status: message.includes("不存在") ? 404 : 500 }
    );
  }
}
