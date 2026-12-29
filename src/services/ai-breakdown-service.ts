/**
 * AI Breakdown Service - 使用 DeepSeek 拆解月度目标
 *
 * 负责：
 * - 构建 AI Prompt
 * - 调用 DeepSeek API
 * - 解析 AI 输出
 * - 验证结果
 */

import { getAiConfig } from "@/lib/ai/config";
import { keponTimeService } from "./kepon-time-service";
import { compareByScheduledTime, formatDateLabel } from "@/domain/task-time";
import type { AIBreakdownInput, AIBreakdownOutput } from "@/domain/kepon";

/** 思考阶段耗尽 token 额度，加额度重试有意义 —— 区别于其他不可重试的失败。 */
class TruncatedError extends Error {}


export class AIBreakdownService {
  /**
   * 使用 AI 拆解月度目标为可执行任务
   */
  async breakdown(input: AIBreakdownInput): Promise<AIBreakdownOutput> {
    const aiConfig = getAiConfig();
    if (!aiConfig) {
      throw new Error("AI 配置未设置。请在 .env.local 中配置 ANTHROPIC_BASE_URL, ANTHROPIC_AUTH_TOKEN, ANTHROPIC_MODEL");
    }

    const prompt = this.buildPrompt(input);

    /**
     * 额度梯度重试。
     *
     * 推理模型的思考长度有随机性：同一个 prompt 实测输出在 3000~4000 token
     * 波动，8000 多数够用，但偶尔会在思考阶段就耗尽、一个正文块都不剩。
     * 这种失败重试一次就能过，不该让用户看到错误。
     */
    let lastError: Error | null = null;
    for (const maxTokens of [8000, 20000]) {
      try {
        const response = await this.callDeepSeek(prompt, aiConfig, maxTokens);
        const parsed = this.parseResponse(response);
        this.validate(parsed);
        return this.sortByTime(this.dropOutOfMonth(parsed, input.month));
      } catch (error) {
        if (error instanceof TruncatedError) {
          lastError = error;
          continue; // 加额度再来
        }
        throw error;
      }
    }

    throw new Error(
      `AI 多次未能产出完整结果（${lastError?.message ?? "未知原因"}）。` +
        `可以稍后重试，或在 .env.local 换一个非推理模型。`,
    );
  }

  /**
   * 构建 AI Prompt
   */
  private buildPrompt(input: AIBreakdownInput): string {
    const {
      directionTitle,
      monthlyTarget,
      month,
      currentWeek,
      availableTime,
      existingSteps = [],
      existingStepDirectionTitles = {},
    } = input;

    // 解析月份
    const [year, monthNum] = month.split("-").map(Number);
    const monthName = `${year}年${monthNum}月`;

    /**
     * 把每一周的真实日期范围写进 prompt，而不是让模型自己推算。
     *
     * 复用 keponTimeService 是关键：它是 UI 和存储用的同一套周计算
     * （周一到周日、从本月第一个周一起算）。模型自己算容易把周数和
     * 日期对错位，导致任务显示在错误的周里。
     */
    const allWeeks = keponTimeService.getAllWeeksInMonth(month);
    const upcoming = allWeeks.filter((w) => w.weekNumber >= currentWeek);
    const lastWeek = allWeeks.length;
    const remainingWeeks = upcoming.length;

    const weekLines = upcoming
      .map((w) => {
        const tag = w.weekNumber === currentWeek ? "（本周）" : "";
        return `- 第 ${w.weekNumber} 周${tag}：${w.start} ~ ${w.end}`;
      })
      .join("\n");

    /**
     * 每周 4~6 个任务。
     *
     * 给明确区间而不是让模型自由决定：实测不给数量要求时它倾向于
     * 每周只排 2~3 条就收尾，对「本月读完 3 本书」这种目标明显偏薄。
     * 按剩余周数算总量，月末拆解时不会强行凑数。
     */
    const minSteps = remainingWeeks * 4;
    const maxSteps = remainingWeeks * 6;

    // 格式化可用时间
    const timeSlots = this.formatAvailableTime(availableTime);

    /**
     * 示例里的日期用真实的「下一个可排日期」，而不是写死的某一天。
     * 写死的日期（之前是 ${month}-21）可能根本不在当前周里，
     * 模型会照抄，排出不合逻辑的时间。
     */
    const exampleDate = upcoming[0]?.start ?? `${month}-01`;
    const exampleTitle = `${formatDateLabel(exampleDate)}晚20:00-20:45 选书并制定阅读清单：心理、经济、历史、传记各一本`;

    /**
     * 已占用时段，按日期排好列出来。
     *
     * 关键是标注这条属于哪个方向：拆解「运动健康」时，模型要能看到
     * 周三晚 8 点已经被「阅读提升」占了，从而避开 —— 这是跨方向
     * 时间冲突的唯一信息来源。
     */
    const occupiedText =
      existingSteps.length > 0
        ? `\n## 已占用的时段（其他方向已排，必须避开）\n` +
          [...existingSteps]
            .sort((a, b) => (a.scheduledDate ?? "").localeCompare(b.scheduledDate ?? ""))
            .map((s) => {
              const owner = existingStepDirectionTitles[s.directionId] ?? "其他方向";
              const when = s.scheduledDate ?? `第${s.weekNumber}周`;
              const cost = s.estimatedTime ? `，约${s.estimatedTime}` : "";
              return `- [${owner}] ${when}：${s.title}${cost}`;
            })
            .join("\n") +
          `\n\n**不要把新任务排在上述任何时间段**，也不要重复已有内容。`
        : "";

    return `你是一个个人目标拆解助手。用户给你一个月度目标，你需要将它拆解成具体可执行的任务。

## 用户信息
- 方向：${directionTitle}
- 本月目标：${monthlyTarget}
- 当前月份：${monthName}
- 当前第 ${currentWeek} 周

## 可用时间
${timeSlots}${occupiedText}

## 拆解原则
1. **具体到天**：每个任务必须指定具体日期和时间段
2. **时间不冲突**：不同任务不能占用同一时间段，也不能和上面「已占用的时段」重叠
3. **时间匹配**：根据任务类型选择合适时间段
   - 需要专注的深度工作 → 周末上午（整块时间）
   - 轻量阅读/复习 → 工作日晚上（碎片时间）
   - 体力活动 → 根据精力分配
4. **预估准确**：给出合理的时间预估（15分钟、30分钟、1小时、1.5小时等）
5. **避免过载**：不要把所有时间都填满，留出缓冲
6. **保持连贯**：相关任务尽量集中在相近的时间
7. **从本周开始**：优先安排当前周和下周的任务
8. **覆盖到月末**：从第 ${currentWeek} 周一直排到本月最后一周，不要只排本周

## 数量要求
- 本月共 ${lastWeek} 周，从第 ${currentWeek} 周起还剩 ${remainingWeeks} 周
- **每周安排 4～6 个任务，总共 ${minSteps}～${maxSteps} 个**，每一周都要有任务
- 任务要具体可执行（「读第3-5章」而不是「读书」），单个任务不超过 2 小时

## 周日期对应（${monthName}）
${weekLines}

## title 格式（必须严格遵守）
格式：\`M月D日周X<时段>H:MM-H:MM <具体做什么>\`

正确示例：
- \`10月19日周一晚20:00-20:45 选书并制定阅读清单：心理、经济、历史、传记各一本\`
- \`10月24日周六上午9:00-10:30 读《深度工作》第1-3章并记录3个要点\`

错误示例（不要这样写）：
- \`读《深度工作》第3章\`（缺日期和时间）
- \`周一晚上读书\`（缺具体日期、缺时间段、内容太笼统）
- \`10月19日 读书\`（缺时间段和具体内容）

要求：
- 日期和 scheduledDate 必须一致
- 时段词和时间一致：「上午」配 12 点前，「下午」配 12-17 点，「晚」配 18 点后。小时一律写 24 小时制，如「晚20:00」而不是「晚8:00」
- 冒号后写清具体做什么，不要只写「读书」「运动」

## 输出要求
严格按照 JSON 格式输出，不要有任何其他文字：

{
  "steps": [
    {
      "title": "${exampleTitle}",
      "estimatedTime": "45分钟",
      "weekNumber": ${currentWeek},
      "scheduledDate": "${exampleDate}",
      "rationale": "工作日晚上适合碎片化的准备工作"
    }
  ],
  "summary": "根据您的时间安排，本月可以..."
}

注意：
1. scheduledDate 必须是 YYYY-MM-DD 格式，且必须落在上面列出的某一周的区间内
2. weekNumber 必须和 scheduledDate 所属的那一周一致
3. 所有日期都必须在 ${month} 月内，不要排到下个月
4. title 必须符合上面的格式要求，带完整日期、星期、时间段
5. 按时间从早到晚排列 steps
6. 只返回 JSON，不要有其他说明文字，不要用 \`\`\` 代码块包裹

现在请开始拆解：`;
  }

  /**
   * 格式化可用时间
   */
  private formatAvailableTime(availableTime?: AIBreakdownInput["availableTime"]): string {
    if (!availableTime) {
      return `- 工作日晚上：20:00 之后
- 周末上午：9:00 AM - 12:00 PM
- 周末下午：2:00 PM - 5:00 PM`;
    }

    const parts: string[] = [];

    if (availableTime.weekdayEvenings && availableTime.weekdayEvenings.length > 0) {
      parts.push(`- 工作日晚上：${availableTime.weekdayEvenings.join(", ")}`);
    }

    if (availableTime.weekendMornings && availableTime.weekendMornings.length > 0) {
      parts.push(`- 周末上午：${availableTime.weekendMornings.join(", ")}`);
    }

    if (availableTime.weekendAfternoons && availableTime.weekendAfternoons.length > 0) {
      parts.push(`- 周末下午：${availableTime.weekendAfternoons.join(", ")}`);
    }

    return parts.length > 0 ? parts.join("\n") : "（用户未设置可用时间）";
  }

  /**
   * 调用 DeepSeek API
   */
  private async callDeepSeek(
    prompt: string,
    config: { baseUrl: string; apiKey: string; model: string },
    maxTokens = 8000,
  ): Promise<string> {
    const response = await fetch(`${config.baseUrl}/v1/messages`, {
      method: "POST",
      headers: {
        // 跟 lib/ai/stream.ts 一致：两个认证头都发，兼容不同网关
        "content-type": "application/json",
        "anthropic-version": "2023-06-01",
        "x-api-key": config.apiKey,
        authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        /**
         * 关掉思考链。
         *
         * deepseek-flash 这类推理模型的 thinking 块也计入 max_tokens，
         * 而思考长度随机波动 —— 实测同一个 prompt 会在思考阶段就吃掉
         * 大半额度，正文写到一半被截断（报「括号未闭合」）。
         * 这个任务是结构化输出，不需要模型展示推理过程。
         *
         * 实测只有 Anthropic 标准的 {type:"disabled"} 生效；
         * reasoning_effort:"none" 和 enable_thinking:false 都被忽略，
         * thinking:"none" / false 会直接 422。
         */
        thinking: { type: "disabled" },
        max_tokens: maxTokens,
        temperature: 0.7,
        messages: [
          {
            role: "user",
            content: prompt,
          },
        ],
      }),
    });

    if (!response.ok) {
      throw new Error(await describeApiError(response));
    }

    const data = await response.json();

    if (!data.content || !Array.isArray(data.content) || data.content.length === 0) {
      throw new Error("AI 返回格式错误：缺少 content");
    }

    /**
     * 只取 type === "text" 的块，不能假设 content[0] 就是答案。
     *
     * 推理模型（deepseek-flash 等）会先给一个 type: "thinking" 块，
     * 它没有 .text 字段 —— 直接取 content[0].text 会拿到 undefined，
     * 然后在 parseResponse 里炸成
     * "Cannot read properties of undefined (reading 'match')"。
     */
    const text = data.content
      .filter((b: { type?: string }) => b?.type === "text")
      .map((b: { text?: string }) => b.text ?? "")
      .join("");

    if (!text) {
      const types = data.content.map((b: { type?: string }) => b?.type ?? "?").join(", ");

      // 思考阶段就把额度用光了 —— 可重试，交给 breakdown() 加额度再来一次
      if (data.stop_reason === "max_tokens") {
        throw new TruncatedError(
          `AI 在思考阶段用尽了 ${maxTokens} token 额度，未产出正文（块类型：${types}）`,
        );
      }

      throw new Error(`AI 没有返回文本内容（块类型：${types}，stop_reason=${data.stop_reason}）`);
    }

    return text;
  }

  /**
   * 解析 AI 响应
   */
  private parseResponse(response: string): AIBreakdownOutput {
    /**
     * 先剥掉 ```json 代码围栏 —— 模型经常无视「只返回 JSON」的要求，
     * 把结果包在围栏里，或在前后加一段说明。
     */
    let text = response.trim();
    const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fence) text = fence[1].trim();

    /**
     * 用括号配平找出第一个完整的 JSON 对象，而不是贪婪的 /\{[\s\S]*\}/。
     *
     * 贪婪匹配会从第一个 { 一直吃到最后一个 }，一旦 AI 在 JSON 之后又写了
     * 带花括号的说明文字，截出来的片段就是坏的 ——
     * 实测报 "Expected ',' or ']' after array element at position 420"。
     * 这里还要跳过字符串字面量里的括号和转义。
     */
    const start = text.indexOf("{");
    if (start === -1) {
      throw new Error("AI 返回的内容不包含 JSON 对象");
    }

    let depth = 0;
    let inString = false;
    let escaped = false;
    let end = -1;

    for (let i = start; i < text.length; i++) {
      const ch = text[i];

      if (escaped) { escaped = false; continue; }
      if (ch === "\\") { escaped = true; continue; }
      if (ch === '"') { inString = !inString; continue; }
      if (inString) continue;

      if (ch === "{") depth++;
      else if (ch === "}") {
        depth--;
        if (depth === 0) { end = i; break; }
      }
    }

    if (end === -1) {
      throw new Error("AI 返回的 JSON 不完整（括号未闭合，可能被截断）");
    }

    const candidate = text.slice(start, end + 1);

    try {
      return JSON.parse(candidate);
    } catch (error) {
      const detail = error instanceof Error ? error.message : "未知错误";
      throw new Error(`解析 AI 返回的 JSON 失败：${detail}`);
    }
  }

  /**
   * 验证 AI 输出格式
   */
  private validate(output: unknown): asserts output is AIBreakdownOutput {
    if (!output || typeof output !== "object") {
      throw new Error("AI 输出必须是对象");
    }

    const obj = output as Record<string, unknown>;

    // 验证 steps
    if (!Array.isArray(obj.steps)) {
      throw new Error("AI 输出缺少 steps 数组");
    }

    // 验证每个 step
    for (let i = 0; i < obj.steps.length; i++) {
      const step = obj.steps[i];
      if (!step || typeof step !== "object") {
        throw new Error(`第 ${i + 1} 个任务格式错误`);
      }

      const s = step as Record<string, unknown>;

      if (typeof s.title !== "string" || !s.title) {
        throw new Error(`第 ${i + 1} 个任务缺少 title`);
      }

      if (typeof s.estimatedTime !== "string" || !s.estimatedTime) {
        throw new Error(`第 ${i + 1} 个任务缺少 estimatedTime`);
      }

      if (typeof s.weekNumber !== "number" || s.weekNumber < 1 || s.weekNumber > 5) {
        throw new Error(`第 ${i + 1} 个任务的 weekNumber 必须是 1-5 之间的数字`);
      }

      if (typeof s.scheduledDate !== "string" || !s.scheduledDate) {
        throw new Error(`第 ${i + 1} 个任务缺少 scheduledDate`);
      }

      // 验证日期格式
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s.scheduledDate)) {
        throw new Error(`第 ${i + 1} 个任务的 scheduledDate 格式必须是 YYYY-MM-DD`);
      }

      // rationale 是可选的说明，缺了不该让整次拆解失败
      if (s.rationale !== undefined && typeof s.rationale !== "string") {
        throw new Error(`第 ${i + 1} 个任务的 rationale 必须是文本`);
      }
    }

    // 验证 summary
    if (typeof obj.summary !== "string" || !obj.summary) {
      throw new Error("AI 输出缺少 summary");
    }
  }

  /**
   * 丢掉落在目标月份之外的任务。
   *
   * AI 偶尔会排到下个月（实测 18 条里有 1 条）。这些不能入库：
   * NextStep 的 month 字段决定它归属哪个月，日期和月份不一致会让
   * 任务出现在列表里却对不上任何一周。
   *
   * 不为一条坏数据让整次拆解失败 —— 其余十几条都是好的，
   * 过滤掉并在 summary 里如实说明。
   */
  private dropOutOfMonth(result: AIBreakdownOutput, month: string): AIBreakdownOutput {
    const kept = result.steps.filter((s) => s.scheduledDate.startsWith(`${month}-`));
    const dropped = result.steps.length - kept.length;

    if (dropped === 0) return result;

    if (kept.length === 0) {
      throw new Error(
        `AI 排出的 ${result.steps.length} 个任务都不在 ${month}，无法使用。请重试。`,
      );
    }

    return {
      steps: kept,
      summary: `${result.summary}\n\n（已自动略去 ${dropped} 个不在本月的任务）`,
    };
  }

  /**
   * 按时间排序：先日期，同一天按标题里的开始时间。
   *
   * prompt 里要求了「按时间排列」，但模型不保证照做，
   * 而用户是按时间读这份清单的，所以服务端再排一次兜底。
   */
  private sortByTime(result: AIBreakdownOutput): AIBreakdownOutput {
    return {
      ...result,
      steps: [...result.steps].sort(compareByScheduledTime),
    };
  }
}

/**
 * 把网关的错误翻成用户能看懂、且指向正确修复动作的话。
 *
 * 直接把原始 JSON 抛给用户没用 —— 他看到的是
 * `503 {"error":{"code":"model_not_found",...}}`，会以为是代码 bug，
 * 而实际要改的是网关后台的渠道配置或 .env.local 的模型名。
 */
async function describeApiError(response: Response): Promise<string> {
  const raw = await response.text().catch(() => "");

  let code = "";
  let upstream = "";
  try {
    const parsed = JSON.parse(raw);
    code = parsed?.error?.code ?? "";
    upstream = parsed?.error?.message ?? "";
  } catch {
    upstream = raw.slice(0, 200);
  }

  const model = process.env.ANTHROPIC_MODEL ?? "(未设置)";

  // 认证过了但没有渠道可路由 —— 账号侧配置问题，不是代码问题
  if (code === "model_not_found" || /无可用渠道|no available channel/i.test(upstream)) {
    return (
      `AI 服务当前不可用：模型「${model}」在你的账号分组下没有可用渠道。\n` +
      `这不是代码问题 —— 需要在 AI 网关后台为该分组配置渠道，` +
      `或把 .env.local 的 ANTHROPIC_MODEL 换成一个已开通的模型。\n` +
      `（同样的原因会让「AI 对话」一起失效。）\n` +
      `网关原始信息：${upstream}`
    );
  }

  if (response.status === 401 || response.status === 403) {
    return (
      `AI 服务认证失败（${response.status}）：检查 .env.local 的 ANTHROPIC_AUTH_TOKEN。\n` +
      `网关原始信息：${upstream}`
    );
  }

  if (response.status === 429) {
    return `AI 服务限流（429），稍后重试。\n网关原始信息：${upstream}`;
  }

  return `AI 服务调用失败（${response.status}）：${upstream || "无响应内容"}`;
}

/**
 * 导出单例实例
 */
export const aiBreakdownService = new AIBreakdownService();
