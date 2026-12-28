import { NextResponse } from "next/server";
import { getWorkflowLog } from "@/lib/atlas-store";

export const dynamic = "force-dynamic";

/** 节点成长 Workflow 运行日志（discover→enrich→locate→link→persist） */
export async function GET() {
  try {
    return NextResponse.json({ runs: getWorkflowLog(20) });
  } catch {
    return NextResponse.json({ error: "服务异常" }, { status: 500 });
  }
}
