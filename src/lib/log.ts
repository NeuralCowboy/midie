/**
 * 结构化日志：JSON 行输出到 stdout + 内存环形缓冲（供 /api/health 查看最近事件）。
 * 原则：只记录耗时与成败，不记录用户消息内容（隐私）。
 */

export type LogLevel = "info" | "warn" | "error";

interface LogEvent {
  ts: string;
  level: LogLevel;
  kind: string;
  data: Record<string, unknown>;
}

const RING_SIZE = 120;
const ring: LogEvent[] = [];

export function logEvent(kind: string, data: Record<string, unknown> = {}, level: LogLevel = "info"): void {
  const ev: LogEvent = { ts: new Date().toISOString(), level, kind, data };
  ring.push(ev);
  if (ring.length > RING_SIZE) ring.splice(0, ring.length - RING_SIZE);
  const line = JSON.stringify(ev);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

/** 最近事件（新→旧），给 /api/health 用 */
export function recentEvents(n = 20): LogEvent[] {
  return ring.slice(-n).reverse();
}

/** 计时辅助：fn 结束时记录 kind 与毫秒耗时；抛错记 error 后原样上抛 */
export async function timed<T>(
  kind: string,
  fn: () => Promise<T>,
  data: Record<string, unknown> = {}
): Promise<T> {
  const t0 = Date.now();
  try {
    const r = await fn();
    logEvent(kind, { ...data, ms: Date.now() - t0 });
    return r;
  } catch (e) {
    logEvent(
      kind,
      { ...data, ms: Date.now() - t0, err: e instanceof Error ? e.message : String(e) },
      "error"
    );
    throw e;
  }
}
