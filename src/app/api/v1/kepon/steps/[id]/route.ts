/**
 * /api/v1/kepon/steps/[id] - 单个 NextStep 操作
 *
 * PATCH  - 更新任务
 * DELETE - 删除任务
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

/**
 * strict：多出来的字段直接 400，而不是被静默忽略。
 * userId / directionId / done 这类字段不能通过这个接口改。
 */
const patchSchema = z
  .object({
    title: z.string().trim().min(1).max(500).optional(),
    estimatedTime: z.string().trim().max(50).nullable().optional(),
    scheduledDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "scheduledDate 格式应为 YYYY-MM-DD")
      .nullable()
      .optional(),
    weekNumber: z.number().int().min(1).max(5).optional(),
  })
  .strict();

/**
 * PATCH /api/v1/kepon/steps/[id]
 *
 * Body: {
 *   title?: string;
 *   estimatedTime?: string;
 *   scheduledDate?: string;
 *   weekNumber?: number;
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

    const step = await keponService.updateStep(id, parsed.data);

    return NextResponse.json({ step });
  } catch (error) {
    console.error("Failed to update step:", error);
    const message = error instanceof Error ? error.message : "更新任务失败";
    return NextResponse.json(
      { error: message },
      { status: message.includes("不存在") ? 404 : 500 }
    );
  }
}

/**
 * DELETE /api/v1/kepon/steps/[id]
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

    await keponService.deleteStep(id);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to delete step:", error);
    const message = error instanceof Error ? error.message : "删除任务失败";
    return NextResponse.json(
      { error: message },
      { status: message.includes("不存在") ? 404 : 500 }
    );
  }
}
