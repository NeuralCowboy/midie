import { NextResponse } from "next/server";
import { applyDream, lastDreamAt, listDreams, runDream } from "@/lib/dream";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    dreams: listDreams(),
    lastDreamAt: lastDreamAt(),
  });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  if (body.apply) {
    applyDream(String(body.apply));
    return NextResponse.json({ ok: true, dreams: listDreams() });
  }
  if (body.run) {
    const report = await runDream();
    return NextResponse.json({ ok: true, report, dreams: listDreams() });
  }
  return NextResponse.json({ error: "未知操作" }, { status: 400 });
}
