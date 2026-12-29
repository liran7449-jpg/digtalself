# Agent 手册：项目事实、规则与踩坑

> 给任何 AI 助手 / 新协作者看的。和 `docs/PROJECT_RULES.md`（总规范）配合使用：
> 规范讲原则，本手册讲**这个项目具体的事实和已经踩过的坑**。
> 内容过时了就直接改这份文件，不要只记在某个工具的私有记忆里。

最后核对：2026-12-25

---

## 1. 环境事实

| 项 | 现状 |
|---|---|
| 应用 | Next.js 16（Turbopack）+ React 19 + Tailwind v4 + TypeScript，App Router |
| 本地数据库 | Docker 里的 Postgres（`digitalself-postgres:5432`），库名 `digitalself`，**里面是用户的真实数据** |
| 测试库 | 同一实例上的 `digitalself_test`，以及临时库 `digitalself_e2e` 等 |
| 线上 | Vercel 项目 `ranlee`，域名 `digitalself.cloud`；数据库 Supabase（PostgreSQL 17） |
| Railway | **已弃用**。旧文档（`DEPLOYMENT.md`、`SESSION_2026-09-*.md`）里的 Railway 说法都过时 |
| 部署 | 推 `main` 即自动部署生产；构建命令是 `next build`，**不会跑 migration** |
| 账号 | 两个真实用户：`ran`（id = `me`）和 `manman`（慢慢） |
| 时区 | 用户在北京；线上服务器是 UTC |

## 2. 数据安全（最高优先级）

- 本地库 `digitalself` 和生产库都是真实数据。会写库的验证**只能**跑在 `_test` / `_e2e` 等临时库上。
- 单元测试的隔离在配置层：`vitest.config.ts` 的 `setupFiles`（`src/test/setup-env.ts`）在任何模块 import 之前把 `DATABASE_URL` 指向 `digitalself_test`，`test-setup.ts` 的守卫硬校验库名以 `_test` 结尾。**守卫检查的变量必须是代码实际读的变量**（曾经查错变量，测试全绿却写进了真实库）。
- 验证隔离是否生效：记下真实库行数 → 跑一轮测试 → 再对比，计数不变才算通过。
- 动生产数据库前：备份 → 在生产数据副本上演练 → dry-run → 执行 → 独立核对行数。完整步骤见 `.claude/skills/release/SKILL.md`。
- 破坏性操作（DROP / TRUNCATE / 重置 / 覆盖）一律先问用户，见 `PROJECT_RULES.md` §14。

## 3. 代码规则（每条都对应一次真实事故）

### 3.1 写接口必须做字段白名单
- 路由层用 zod `.strict()` 校验请求体，多余字段直接 400。
- service 层再逐字段挑出允许的字段，**不要把 patch 对象整个传给 `.set()`**。
- 新建记录时，引用的外部 id（方向、Moment、目标等）必须校验属于当前用户。
- 事故：任务和改变记录的 PATCH 曾把请求体原样写库，带上 `userId` 就能把数据挪进别人的账号。

### 3.2 多用户隔离
- 用 `repoFor(userId)` / `getRepo()`，repository 内部自带 userId 过滤；`userRepo` 是唯一例外。
- 唯一可靠的安全网是 `src/repositories/isolation.test.ts`。新增 repository 方法必须在那里补跨用户断言。
- 验证测试有效：故意去掉过滤条件，确认对应用例会失败。

### 3.3 时间一律按北京时间
- 显示时刻、判断「今天是哪天」、问候语，必须走 `src/domain/day-key.ts` 的函数（`toDayKey` / `formatClock` / `timeOfDay` / `chinaWallClock`）。
- **不要直接调用 `Date#getHours()` / `getDay()` 处理用户时间**，线上服务器是 UTC。
- 一天的边界在凌晨 4 点（`DAY_BOUNDARY_HOUR`），凌晨 2 点的记录归前一天。
- 测试用固定的 UTC 时刻（如 `new Date("2026-12-23T04:46:00Z")`），不要用本地 `setHours`。用 `TZ=UTC npx vitest run` 验证。

### 3.4 Migration
- 生产库由 `drizzle-kit push` 建出，**没有 `drizzle.__drizzle_migrations` 表**，不能跑 `drizzle-kit migrate`。每次用专门脚本在单个事务里执行（参考 `scripts/apply-kepon-migration.mjs`）。
- 先迁库、再合 `main`。migration 只做增量，保证旧代码在新结构上仍能运行。
- 已执行过的 migration 文件不改；生成后先读 SQL 再执行。
- `drizzle-kit` 必须在项目根目录运行。

### 3.5 其他
- 读 env 路径的模块用 `path.resolve`，不要用 `join`（绝对路径会被拼错）。
- `"use client"` 模块导出的常量过不了 RSC 边界，共享常量放 `src/domain/`。
- 自定义按钮显式写 `type="button"`，否则在 `<form>` 里会触发提交。
- Tailwind v4 用 `duration-[var(--x)]`，不要写 `duration-[--x]`（会静默失效）。
- AI 专属色 `--color-ai` 只给 AI 用；新 UI 只用 `globals.css` 里的 token，不写裸 hex。

## 4. 本地运行与验证的坑

- **启动 dev 前先清掉继承的 AI 变量**：
  `env -u ANTHROPIC_BASE_URL -u ANTHROPIC_AUTH_TOKEN -u ANTHROPIC_MODEL -u ANTHROPIC_API_KEY npm run dev`
  某些 AI 工具的终端自带 `ANTHROPIC_*`，系统环境变量优先于 `.env.local`，应用会打到错误的网关（症状：「分组 … 无可用渠道」）。
- **同一目录只能跑一个 `next dev`**。要切到临时库测试，必须先停掉现有的 dev，测完再切回来。
- 启动前确认 dev 连的是哪个库：默认读 `.env.local` 的 `DATABASE_URL`，即真实库。
- 本地构建缓存可能导致 `next/font/google` 报错；在全新目录（不带 `.next`）里重新构建可以判断是不是代码问题。
- 本机访问 Vercel CLI/API 要走代理：`HTTPS_PROXY=http://127.0.0.1:7897`，否则命令会挂起。
- 生产是 PG 17，本地 Docker 是 16，`pg_dump` 用 `docker run --rm postgres:17-alpine pg_dump`。
- Playwright：用 `waitForURL` 等待导航，不要用 `networkidle`；用 `getByRole` 限定，避免命中隐藏元素。

## 5. 凭据

- 不在代码、文档、日志里写任何真实凭据。提交前运行 `node scripts/check-secrets.mjs --staged`。
- 生产连接串不进仓库；用的时候只在进程内读取，输出要脱敏。
- **待办**：Supabase 数据库密码曾在 `73da457` 中提交到 GitHub 历史，需要在 Supabase 重置，并同步更新 Vercel 的 `DATABASE_URL`。

## 6. 和用户协作的约定

- **只做被要求的事，最小改动。** 外部评审、报告里的建议不能直接照做；改变已有行为之前先确认用户的意图。（例：报告建议 AI 上下文改成「近 14 天」，用户要保留「全部历史最多 300 条」。）
- 先说清楚要改什么、为什么，用户确认后再动手；文案和视觉改动先给草稿或示例让用户挑。
- 工作区里不是这次任务的改动不要提交、不要还原；提交时只 `git add` 指定文件。
- 每次版本更新：`docs/版本说明.md` 顶部加一条、中文 commit message、annotated tag。
- 推送到 `main` = 上线，推送前必须得到用户确认。

## 6.1 发布节奏

- **不要为小改动单独上线。** 每次推 `main` 都触发一次生产构建，小修复频繁发只会制造构建噪音，也让真正的问题不容易被发现。
- 小修复、文案、样式：攒着，一周一次，或攒到三四项一起发。
- 立刻发的只有两种：线上正在出错（用户打不开、数据写不进去），或安全问题。
- 数据库改动和纯代码改动分开。纯代码改动就是一次普通合并，不需要备份和演练。
- 没上线的改动先提交在功能分支上，本地验证，等下一次正式发布一起带上。

## 7. 产品与文案约定

- 产品定位是 Digital Self：记录是为了让人「看见自己正在成为怎样的人」，不是效率工具。避免 dashboard 感、KPI、打分。
- 写给用户的 AI 文字：温和、叙述式、像朋友讲述，**不要用反问句**，不说教、不贴标签。
- **公开内容两个账号都能看到**：更新日志、更新弹窗、页面文案里不要放私人含义，措辞需要用户确认。
- 页面说明文案尽量不用「你」开头（例：Kepon 页「定义方向，AI 拆解成每天可执行的事。」）。

## 8. 当前状态与未决事项（2026-12-25）

- **AI 对话上下文**：全部历史最多 300 条 Moment（用户决定保留）。但系统提示词和界面仍写「近 14 天」，文案与逻辑不一致，待修。
- **AI 对话定位**：「镜子」（用用户自己的话对话）还是「数字分身」（第一人称），未定。
- **周报**：做过一版，用户认为不符合期望，封存在本地分支 `feature/weekly-summary`，未推送、未上线。风格方向是「温和叙述式、无反问」。
- **评审报告**：`Digital-Self-2026_12_23产品评审报告.md`（未纳入版本库）。待办方向：回看与洞察（搜索、筛选）、目标体系收敛（Me / Kepon / Today 三套目标未打通）、数据导出与注销、PWA。
- **工作区遗留**：`WhatsNewModal.tsx`（标题拆行、圆点对齐）和 `ImageUploader.tsx` 的改动未提交。

## 9. 部署遗留（2026-12-29 排查）

- **Railway 仍连着 GitHub 仓库**（项目 `innovative-comfort`，服务 id `1b5d8fa4-…`）。每次推送都部署失败。已弃用，建议在 Railway 控制台断开 GitHub 关联，并确认旧数据库里没有要保留的数据后删除（旧库用的是已泄露的密码）。
- **`ranlee` 的预览部署会失败**，原因是预览环境没有 `DATABASE_URL`（构建日志：`DATABASE_URL 环境变量未设置`）。只影响推功能分支时的自动预览，不影响生产。用户决定暂时不动。不要把生产的 `DATABASE_URL` 配给预览环境。
- 旧 Vercel 项目 `digtalself`（从未部署成功、无环境变量、无域名）已于 2026-12-29 删除。
