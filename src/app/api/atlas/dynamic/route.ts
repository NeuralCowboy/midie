import { NextResponse } from "next/server";
import { getDynamic } from "@/lib/atlas-store";

export const dynamic = "force-dynamic";

/** 图谱动态增量：用户搜索生长出来的节点与关系 */
export async function GET() {
  try {
    return NextResponse.json(getDynamic());
  } catch {
    return NextResponse.json({ error: "服务异常" }, { status: 500 });
  }
}
