---
name: release
description: 把一个功能分支安全上线到生产（Vercel + Supabase）。包括本地验证、migration 演练、生产备份、单事务迁库、更新公告、快进合并 main、等部署、线上验证和收尾。用户说「上线」「发布」「推到线上」「合并推送」时使用。
---

# 上线 SOP（Today / Digital Self）

最高原则见 `docs/PROJECT_RULES.md`：用户数据安全 > 可恢复性 > 功能正确性。
生产库里是真实用户的数据（至少两个账号）。**每一个会写生产的步骤，执行前都要单独问用户。**
「执行吧」只批准当前这一步，不代表后面的步骤也批准了。

## 环境事实（旧文档里关于 Railway 的说法已过时）

- 推 `main` 就会自动部署生产（Vercel Git 集成）。构建命令是 `next build`，**不会跑 migration**，所以必须**先迁库，再合 main**。
- 生产库是用 `drizzle-kit push` 建的，**没有 `drizzle.__drizzle_migrations`**，禁止执行 `drizzle-kit migrate`（会从 0000 开始跑，然后报错）。
- 生产连接串只存在 `scripts/add-vercel-env.sh` 里（已 gitignore）。只能在进程内读取，不打印、不写进任何文件。输出要经过 `sed -E 's#(postgres(ql)?://)[^@ ]*@#\1<cred>@#g'` 脱敏。
- 访问 Vercel CLI/API 必须走代理：`HTTPS_PROXY=http://127.0.0.1:7897 HTTP_PROXY=http://127.0.0.1:7897`，否则命令会挂起。连 Supabase Postgres 不需要代理。
- 生产是 PG 17，本地容器是 16。pg_dump 要用 `docker run --rm postgres:17-alpine pg_dump`。
- 本地数据**不同步**到线上。只允许「生产 → 本地」的只读拷贝。
- 在 Claude Code 终端里启动 dev 之前，先 `unset ANTHROPIC_API_KEY ANTHROPIC_BASE_URL ANTHROPIC_AUTH_TOKEN`，否则会覆盖 `.env.local`。

## 步骤

### 1. 盘点改动

```bash
git status -sb
git log --oneline origin/main..HEAD
git diff --stat origin/main...HEAD
ls drizzle/*.sql | tail -5      # 有没有新 migration
```

- 工作区里和这次上线无关的改动、未跟踪文件，一律不 `git add`。逐个点名问用户。
- 提交前执行 `git add -A --dry-run | rg '\.db|^data/|\.env|\.backups|add-vercel-env'`，结果必须为空。
- 执行 `node scripts/check-secrets.mjs`，结果必须通过。

### 2. 本地验证

- `npx tsc --noEmit`、单元测试、`npx next build`，三项全过。
- e2e 和手动点页面都只能用临时库或测试库（`digitalself_test`），不能碰用户的真实本地库。
- 如果涉及 AI 功能：提醒用户去 Vercel 控制台确认生产的 `ANTHROPIC_BASE_URL` 和 Key 可用（都是 Sensitive 变量，CLI 读不到值）。

**没有新 migration 时跳到第 6 步。**

### 3. 写生产执行脚本

以 `scripts/apply-kepon-migration.mjs` 为模板，新建 `scripts/apply-<feature>-migration.mjs`：

- 读取 `drizzle/` 下这次的 SQL，按 `--> statement-breakpoint` 切分成语句。
- 前置检查：确认结构停在上一版（新表不存在、旧表都在），否则拒绝执行。
- 所有语句放在**一个事务**里执行，并设置 `SET LOCAL lock_timeout='5s'` 和 `statement_timeout='60s'`。
- 提交前在同一事务里校验：新表、新列都已存在；**已有表的行数一条不差**。任何一项不符就整体回滚。
- 支持 `--dry-run`：完整执行并校验，最后 ROLLBACK。
- 已经在本地执行过的 migration 文件不能改。只在生产上的行为不同时（比如不复制本地数据），在脚本里过滤，并断言过滤掉的条数。
- migration 只做增量（加表、加列）。旧代码要能在新结构上正常运行，这样先迁库后部署才安全。

### 4. 演练（生产只读）

用 `CLOUD_DB_URL="<生产连接串，进程内读取>" node scripts/rehearse-migration.mjs`，把生产快照拷到本地 `digitalself_rehearsal` 库（每次运行重建，生产全程只读）。在副本上跑第 3 步的脚本，逐表对比行数，再用副本数据跑一遍页面。

### 5. 备份 → dry-run → 正式迁库（每一步单独问用户）

```bash
umask 077 && mkdir -p .backups
# 主备份：docker run --rm postgres:17-alpine pg_dump -Fc → .backups/prod-<日期>.dump，chmod 600
# 校验主备份：pg_restore 到本地临时库（用完即删），逐表比对行数（含 0008 之后新增的表）
# 辅助 JSON 备份（可选）：node scripts/backup-cloud.mjs → backups/cloud-backup-*.json
#   再 node scripts/verify-backup.mjs backups/cloud-backup-<时间>.json
DATABASE_URL="$(node -e '...从 add-vercel-env.sh 提取...')" node scripts/apply-<feature>-migration.mjs --dry-run
DATABASE_URL="..." node scripts/apply-<feature>-migration.mjs
```

- `backup-cloud.mjs` / `verify-backup.mjs` 只导出、校验旧表（users、days、moments、goals 等），**不含 0008 之后新增的表**，不能当唯一备份。以 pg_dump 为准。
- 遇到 DNS/网络错误（如 `ENOTFOUND`）时，先确认库没有被改动，再排查网络。不要盲目重试正式执行。
- 迁库后重新核对行数基线。

### 6. 更新公告（新功能才做，先给用户看草稿，确认后再改）

- `src/lib/version.ts`：`APP_VERSION` 递增（如 1.2.0 → 1.3.0），`CHANGELOG` 里加对应条目（title / description / highlights / 可选 cta）。每个账号登录后会弹一次。
- `/changelog` 页面的 `updates` 数组加当天条目（`rg -n "const updates" src/app`）。
- `src/lib/changelog.ts` 的 `getLatestChangelogDate()` 改成当天日期，用于显示小红点。
- `docs/版本说明.md` 顶部加一条。
- **所有账号都能看到公告**，私人内容要先和用户确认措辞。

### 7. 快进合并 main（问用户「推送吗」）

```bash
git fetch origin
git log --oneline <branch>..origin/main   # 必须为空，否则先 rebase/merge 再重新验证
git push -u origin <branch>
git push origin <branch>:main             # 只允许快进，禁止 --force
git fetch . <branch>:main                  # 同步本地 main
```

### 8. 等部署

每 15 秒带代理跑一次 `vercel ls ranlee --prod < /dev/null`（单次超时 40 秒），直到最新一条部署是 `● Ready`。如果是 `Error` 或 `Canceled`，用 `vercel inspect <url> --logs` 看构建日志。

**Vercel CLI 卡住或没输出时**，改从 GitHub 查（Vercel 会把状态回报到提交上，带代理即可，不需要 gh）：

```bash
SHA=$(git rev-parse HEAD)
curl -s -x http://127.0.0.1:7897 "https://api.github.com/repos/liran7449-jpg/digtalself/commits/$SHA/statuses"
```

只看 context 为 `Vercel – ranlee`、且对应 `Production – ranlee` 的那条。同一提交上还会有别的状态：
- `Vercel – ranlee` 的 Preview 失败：预览环境没有 `DATABASE_URL`，预期内，不影响生产。
- 其他项目（旧 Vercel 项目、Railway）发来的 failure 与线上无关，见手册「遗留」。

### 9. 线上验证

- 用 curl 检查 `/`、`/login`、`/changelog`。未登录时返回 302 跳转登录页，属于正常。
- 请用户登录后确认：更新弹窗出现一次、新功能页面能正常使用、原有数据完好、AI 功能能用。

### 10. 收尾

- 打 annotated tag：`git tag -a v<APP_VERSION> -m "..."`，然后 `git push origin v<APP_VERSION>`。
- 把这次新发现的坑写进 memory（`digital-self-production.md`）。
- 列出遗留事项，比如待重置的 Supabase 密码（曾在 73da457 提交到 GitHub 历史）。

## 回滚

- **代码**：在 Vercel 控制台把上一个 Ready 的部署 Promote 回生产（最快），或者 revert 提交后推 main。因为 migration 只做增量，旧代码能在新结构上运行，代码回滚不需要动库。
- **数据**：只在确认数据损坏时，用 `.backups/` 里这次的 dump 恢复。恢复前先 dump 一份当前状态，并征得用户同意。
