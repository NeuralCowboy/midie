import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { recentEvents } from "@/lib/log";
import { webHealth } from "@/lib/web";

export const dynamic = "force-dynamic";

const STARTED_AT = Date.now();

/** 健康检查：进程存活、数据库可读、内存水位、最近日志事件 */
export async function GET() {
  let db = false;
  try {
    db = (getDb().prepare("SELECT 1 AS ok").get() as { ok: number }).ok === 1;
  } catch {
    db = false;
  }
  const mem = process.memoryUsage();
  return NextResponse.json({
    ok: db,
    db,
    uptime_s: Math.round((Date.now() - STARTED_AT) / 1000),
    node: process.version,
    rss_mb: Math.round(mem.rss / 1048576),
    heap_mb: Math.round(mem.heapUsed / 1048576),
    web: webHealth(),
    events: recentEvents(20),
  });
}
