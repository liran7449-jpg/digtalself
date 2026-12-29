"use client";

/**
 * 行为埋点：浏览器端。
 *
 * 一次「打开」= 一个会话 sid。距上次活动超过 30 分钟算新会话，
 * 同一次使用里刷新、切页面不重复计。
 * 停留时长只算页面在前台的时间：切走、锁屏、关闭时结算这一段。
 * 事件攒在内存里，切到后台时用 sendBeacon 一次发出，不拖慢页面。
 *
 * 状态放在模块级而不是组件里：每个页面各自渲染 AppShell，
 * 切页面时这个组件会卸载重建，放在 ref 里的队列会跟着丢。
 *
 * 只上报路径、时长、点了哪个菜单。不读取页面上的任何内容。
 */

import { useEffect } from "react";
import { usePathname } from "next/navigation";

const SESSION_GAP_MS = 30 * 60 * 1000;
const STORE_KEY = "ds_session";
const ENDPOINT = "/api/v1/events";

type Queued = { name: string; at: number; props: Record<string, string | number> };

/** /moments/01M… → /moments/_id，/days/2026-12-28 → /days/_date，避免把 id 当成不同页面 */
export function normalizePath(p: string): string {
  return (
    p
      .split("?")[0]
      .split("/")
      .map((seg) => {
        if (/^\d{4}-\d{2}-\d{2}$/.test(seg)) return "_date";
        if (/^\d{4}-W\d{2}$/.test(seg)) return "_week";
        if (/^[0-9A-HJKMNP-TV-Z]{26}$/.test(seg)) return "_id";
        return seg;
      })
      .join("/")
      .slice(0, 64) || "/"
  );
}

// ---- 模块级状态：整个标签页只有一份 ----
const queue: Queued[] = [];
let sid = "";
let page: { path: string; since: number | null } = { path: "", since: null };
let installed = false;

function readStore(): { sid: string; last: number } | null {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeStore() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ sid, last: Date.now() }));
  } catch {}
}

function newSid(): string {
  const a = new Uint8Array(12);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 20);
}

function device(): string {
  return window.matchMedia("(pointer: coarse)").matches ? "mobile" : "desktop";
}

function flush() {
  if (queue.length === 0) return;
  const body = JSON.stringify({ events: queue.splice(0, 50) });
  if (!navigator.sendBeacon?.(ENDPOINT, body)) {
    fetch(ENDPOINT, { method: "POST", body, keepalive: true }).catch(() => {});
  }
  if (queue.length > 0) flush();
}

/** 确保有一个有效会话；超时则开新会话并记一次打开 */
function ensureSession() {
  const now = Date.now();
  const s = readStore();
  if (s && now - s.last < SESSION_GAP_MS) {
    sid = s.sid;
  } else {
    sid = newSid();
    queue.push({ name: "app_open", at: now, props: { sid, path: normalizePath(location.pathname), device: device() } });
  }
  writeStore();
}

/** 结算当前页面这一段前台时长 */
function settle() {
  if (page.since === null || !page.path) return;
  const ms = Date.now() - page.since;
  page.since = null;
  if (ms >= 1000) queue.push({ name: "page_time", at: Date.now(), props: { sid, path: page.path, ms } });
  writeStore();
}

function install() {
  if (installed) return;
  installed = true;

  ensureSession();

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      settle();
      flush();
    } else {
      ensureSession();
      page.since = Date.now();
    }
  });

  window.addEventListener("pagehide", () => {
    settle();
    flush();
  });

  document.addEventListener(
    "click",
    (e) => {
      const el = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-track-nav]");
      if (!el?.dataset.trackNav) return;
      queue.push({
        name: "nav_click",
        at: Date.now(),
        props: { sid, from: normalizePath(location.pathname), target: el.dataset.trackNav },
      });
      if (queue.length >= 20) flush();
    },
    true,
  );
}

/** 路由变化：结算上一页，开始计下一页 */
function enterPage(pathname: string) {
  const next = normalizePath(pathname);
  if (page.path === next) return;
  settle();
  page = { path: next, since: document.visibilityState === "visible" ? Date.now() : null };
}

export function Tracker() {
  const pathname = usePathname();

  useEffect(() => {
    install();
  }, []);

  useEffect(() => {
    enterPage(pathname);
  }, [pathname]);

  return null;
}
