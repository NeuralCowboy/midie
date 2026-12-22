import { NextResponse } from "next/server";
import { recordSignal } from "@/lib/memory";

export const dynamic = "force-dynamic";

/** 隐式行为信号：展开细看 / 停留 / 重新规划 / 提及。前端自动上报，用户无感知。 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const kind = String(body.kind || "");
    const item = String(body.item || "").slice(0, 120);
    if (!kind || !item) return NextResponse.json({ error: "参数不全" }, { status: 400 });
    recordSignal(
      kind,
      item,
      body.city ? String(body.city).slice(0, 20) : undefined,
      body.type ? String(body.type).slice(0, 20) : undefined,
      body.meta ? JSON.stringify(body.meta).slice(0, 500) : undefined
    );
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "服务异常" }, { status: 500 });
  }
}
