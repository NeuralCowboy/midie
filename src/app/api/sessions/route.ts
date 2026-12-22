import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const rows = getDb()
    .prepare(
      "SELECT s.id, s.title, s.created_at, (SELECT COUNT(*) FROM messages m WHERE m.session_id=s.id) c FROM sessions s WHERE s.kind='chat' ORDER BY s.created_at DESC LIMIT 60"
    )
    .all();
  return NextResponse.json({ sessions: rows });
}
