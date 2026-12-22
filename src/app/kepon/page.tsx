/**
 * Kepon 主页面
 *
 * 左侧：方向列表 + 本月目标 + AI 拆解入口
 * 右侧：本月计划（周切换 + 任务列表）+ 本月改变
 *
 * 跟其他页面一样自己包 AppShell —— 根 layout 不提供导航，
 * 漏掉就没有一级菜单栏。width="wide" 是带侧栏页面的约定（同 Today / Moments）。
 */

import { AppShell } from "@/components/layout/AppShell";
import { KeponClient } from "./KeponClient";

// 个人数据每次都要读最新的，不缓存
export const dynamic = "force-dynamic";

export default function KeponPage() {
  return (
    <AppShell current="/kepon" width="wide">
      <KeponClient />
    </AppShell>
  );
}
