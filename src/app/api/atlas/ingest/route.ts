import { NextResponse } from "next/server";
import { runAtlasWorkflow } from "@/lib/atlas-store";

export const dynamic = "force-dynamic";

/** 手动触发节点成长 Workflow（测试/调试用；聊天主循环会自动调用） */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const text = String(body.text || "");
    if (!text) return NextResponse.json({ error: "空文本" }, { status: 400 });
    const wf = await runAtlasWorkflow(text);
    return NextResponse.json({
      ok: true,
      added: wf.added,
      edges: wf.edges,
      engine: wf.engine,
      steps: wf.steps,
    });
  } catch {
    return NextResponse.json({ error: "服务异常" }, { status: 500 });
  }
}
