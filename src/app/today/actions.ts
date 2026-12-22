"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getRepo } from "@/repositories";
import { addDays, toDayKey } from "@/domain/day-key";
import {
  eveningReflectionSchema,
  morningSetupSchema,
  quickCaptureSchema,
} from "@/domain/models";
import {
  MOOD_VALUES,
  PLAN_PRIORITY_VALUES,
  type PlanPriority,
  type PlanStatus,
} from "@/domain/enums";
import { InvalidTransitionError } from "@/domain/transitions";

export type ActionResult = { ok: true } | { ok: false; error: string };

/** Morning Setup 提交。三项都可为空 —— IA 第 6.1 节：绝不强制填写。 */
export async function submitMorningSetup(
  formData: FormData,
): Promise<ActionResult> {
  const repo = await getRepo();
  const raw = {
    mood: (formData.get("mood") as string) || null,
    focus: ((formData.get("focus") as string) || "").trim() || null,
  };

  const parsed = morningSetupSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: "输入不合法，请检查后重试。" };
  }

  const date = toDayKey();
  const day = await repo.days.applyMorningSetup(date, parsed.data);

  /**
   * 新的一天开始时静默把没做完的带过来 —— 不弹横幅、不提示。
   *
   * 但如果昨晚在 End My Day 说过「就这样吧」，那是明确的决定，
   * 早上不能悄悄推翻它。dismissCarry 当时标在了今天这一行上。
   *
   * carryOverUnfinished 幂等，重复提交 Morning Setup 不会重复生成。
   */
  if (!day.carryDismissed) {
    await repo.plans.carryOverUnfinished(date);
  }

  revalidatePath("/today");
  return { ok: true };
}

/** Quick Capture。PRD 第 10 节：最低摩擦，只有文字是必需的。 */
export async function captureMoment(formData: FormData): Promise<ActionResult> {
  const repo = await getRepo();
  const parsed = quickCaptureSchema.safeParse({
    content: formData.get("content"),
    type: (formData.get("type") as string) || "thought",
    mediaPaths: [],
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "内容不能为空。",
    };
  }

  await repo.moments.capture(parsed.data);
  revalidatePath("/today");
  return { ok: true };
}

export async function deleteMoment(id: string): Promise<ActionResult> {
  const repo = await getRepo();
  if (!id) return { ok: false, error: "缺少 id。" };
  // 硬删除，PRD 第 31 节隐私要求
  await repo.moments.remove(id);
  revalidatePath("/today");
  return { ok: true };
}

/** "HH:mm"；空串代表不定时 */
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function parseTime(raw: unknown): string | null {
  const s = String(raw ?? "").trim();
  return TIME_RE.test(s) ? s : null;
}

/** 非法或缺失时回落到 normal，不因为一个坏值就拒绝整次提交。 */
function parsePriority(raw: unknown): PlanPriority {
  const s = String(raw ?? "");
  return (PLAN_PRIORITY_VALUES as readonly string[]).includes(s)
    ? (s as PlanPriority)
    : "normal";
}

/* ---------------- 状态随时可改 ---------------- */

const stateFieldSchema = z.discriminatedUnion("field", [
  z.object({ field: z.literal("mood"), value: z.enum(MOOD_VALUES).nullable() }),
  z.object({
    field: z.literal("focus"),
    value: z.string().trim().max(280).nullable(),
  }),
]);

/**
 * 单项更新 mood / focus。
 * 不复用 submitMorningSetup —— 那个是整体覆盖，用它改 mood 会把 focus 清空。
 */
export async function updateDayState(
  field: "mood" | "focus",
  value: string | null,
): Promise<ActionResult> {
  const repo = await getRepo();
  const parsed = stateFieldSchema.safeParse({
    field,
    value: value === "" ? null : value,
  });
  if (!parsed.success) return { ok: false, error: "这个值不合法。" };

  await repo.days.updateState(toDayKey(), {
    [parsed.data.field]: parsed.data.value,
  });
  revalidatePath("/today");
  return { ok: true };
}

/* ---------------- 计划项 ---------------- */

export async function setPlanStatus(
  id: string,
  status: PlanStatus,
): Promise<ActionResult> {
  const repo = await getRepo();
  try {
    await repo.plans.setStatus(id, status);
    revalidatePath("/today");
    return { ok: true };
  } catch (e) {
    if (e instanceof InvalidTransitionError) {
      return { ok: false, error: e.message };
    }
    throw e;
  }
}

export async function updatePlanItem(
  id: string,
  formData: FormData,
): Promise<ActionResult> {
  const repo = await getRepo();
  const title = ((formData.get("title") as string) || "").trim();
  if (!title) return { ok: false, error: "标题不能为空。" };
  if (title.length > 200) return { ok: false, error: "标题太长了。" };

  await repo.plans.update(id, {
    title,
    startAt: parseTime(formData.get("startAt")),
    priority: parsePriority(formData.get("priority")),
  });
  revalidatePath("/today");
  return { ok: true };
}

/** 只改优先级，不动其他字段。行内切换用。 */
export async function setPlanPriority(
  id: string,
  priority: PlanPriority,
): Promise<ActionResult> {
  const repo = await getRepo();
  if (!PLAN_PRIORITY_VALUES.includes(priority)) {
    return { ok: false, error: "优先级不合法。" };
  }
  await repo.plans.update(id, { priority });
  revalidatePath("/today");
  return { ok: true };
}

export async function deletePlanItem(id: string): Promise<ActionResult> {
  const repo = await getRepo();
  if (!id) return { ok: false, error: "缺少 id。" };
  await repo.plans.remove(id);
  revalidatePath("/today");
  return { ok: true };
}

export async function addPlanItem(formData: FormData): Promise<ActionResult> {
  const repo = await getRepo();
  const title = ((formData.get("title") as string) || "").trim();
  if (!title) return { ok: false, error: "写下要做的事。" };

  const date = toDayKey();
  await repo.days.ensure(date); // plan_items.date 外键指向 days
  await repo.plans.create({
    date,
    title,
    kind: "work",
    status: "planned",
    startAt: parseTime(formData.get("startAt")),
    priority: parsePriority(formData.get("priority")),
    durationMin: null,
    fromAi: false,
    goalId: null,
  });

  revalidatePath("/today");
  return { ok: true };
}

/**
 * 把今天没做完的推到明天。在 End My Day 时问，不在早上催。
 *
 * 复制而非搬移 —— 今天保留自己的记录，Day 视图的历史不能被改写。
 * carryOverUnfinished 的语义是「往回找最近有未完成项的一天」，
 * 所以对明天调用它正好会捞到今天的未完成项，不需要另写反向方法。
 */
export async function carryUnfinishedToTomorrow(): Promise<
  ActionResult & { count?: number }
> {
  const repo = await getRepo();
  const tomorrow = addDays(toDayKey(), 1);
  const res = await repo.plans.carryOverUnfinished(tomorrow);
  revalidatePath("/today");
  return { ok: true, count: res.count };
}

/**
 * 说「就这样吧」——今天没做完的不带走。
 *
 * 标记在**明天**那一行上：明天早上 Morning Setup 会检查这个标记，
 * 否则自动顺延会悄悄推翻这个决定。
 */
export async function declineCarryToTomorrow(): Promise<ActionResult> {
  const repo = await getRepo();
  const tomorrow = addDays(toDayKey(), 1);
  await repo.days.dismissCarry(tomorrow);
  revalidatePath("/today");
  return { ok: true };
}

export async function endMyDay(): Promise<ActionResult> {
  const repo = await getRepo();
  await repo.days.markReadyToReflect(toDayKey());
  revalidatePath("/today");
  return { ok: true };
}

/**
 * 提交晚间反思。三项全可空 —— 每个问题都能跳过。
 * 一旦提交就锁住，repo 层会拒绝第二次写入。
 */
export async function submitReflection(
  formData: FormData,
): Promise<ActionResult> {
  const repo = await getRepo();
  const parsed = eveningReflectionSchema.safeParse({
    eveningMood: (formData.get("eveningMood") as string) || null,
    stayedWithYou: ((formData.get("stayedWithYou") as string) || "").trim() || null,
    learned: ((formData.get("learned") as string) || "").trim() || null,
  });

  if (!parsed.success) {
    return { ok: false, error: "有一项填得不太对，检查一下？" };
  }

  const date = toDayKey();
  try {
    await repo.days.saveReflection(date, parsed.data);
  } catch {
    // 唯一会走到这里的情况是已经反思过了（并发提交或多标签页）
    return { ok: false, error: "今天已经反思过了。刷新看看？" };
  }

  revalidatePath("/today");
  revalidatePath(`/days/${date}`);
  return { ok: true };
}

/**
 * 勾选/取消勾选今天的 Kepon 任务。
 *
 * 放在 Today 的 actions 里而不是调 /api/v1/kepon/steps/:id/toggle：
 * Today 是服务端渲染的，用 server action 能顺带 revalidate，
 * 不需要前端自己维护一份任务状态。
 */
export async function toggleKeponStep(stepId: string): Promise<ActionResult> {
  if (!stepId) return { ok: false, error: "缺少任务 id" };

  try {
    const { KeponService } = await import("@/services/kepon-service");
    const { requireUserId } = await import("@/lib/session");

    const repo = await getRepo();
    const userId = await requireUserId();
    const kepon = new KeponService(repo, userId);

    await kepon.toggleStep(stepId);
    revalidatePath("/today");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "操作失败",
    };
  }
}
