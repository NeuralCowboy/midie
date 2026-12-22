import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const rows = getDb()
    .prepare("SELECT role, content, meta FROM messages WHERE session_id=? ORDER BY id")
    .all(id) as { role: string; content: string; meta: string | null }[];
  return NextResponse.json({
    messages: rows.map((r) => ({ role: r.role, content: r.content, cards: safeCards(r.meta) })),
  });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  db.prepare("DELETE FROM messages WHERE session_id=?").run(id);
  db.prepare("DELETE FROM sessions WHERE id=?").run(id);
  return NextResponse.json({ ok: true });
}

function safeCards(meta: string | null): unknown[] {
  try {
    return meta ? JSON.parse(meta) : [];
  } catch {
    return [];
  }
}
