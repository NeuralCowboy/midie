import { NextResponse } from "next/server";
import { getSettings, saveSettings } from "@/lib/db";
import { chat } from "@/lib/llm";

export const dynamic = "force-dynamic";

function mask(s: string): string {
  if (!s) return "";
  return s.length <= 8 ? "****" : "****" + s.slice(-4);
}

export async function GET() {
  const { apiKey, ...s } = getSettings();
  return NextResponse.json({ ...s, apiKeyMasked: mask(apiKey), hasKey: !!apiKey });
}

export async function POST(req: Request) {
  const body = await req.json();
  if (body.test) {
    try {
      const r = await chat([{ role: "user", content: "请回复四个字：迷蝶正常" }], { temperature: 0 });
      return NextResponse.json({ ok: true, reply: r.content.slice(0, 60) });
    } catch (e) {
      return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "连接失败" });
    }
  }
  const patch: Record<string, unknown> = {};
  for (const k of ["provider", "baseUrl", "model", "autoDream", "dreamHour"]) {
    if (body[k] !== undefined) patch[k] = body[k];
  }
  if (typeof patch.dreamHour === "number") {
    patch.dreamHour = Math.min(23, Math.max(0, Math.round(patch.dreamHour)));
  }
  if (typeof body.apiKey === "string" && body.apiKey !== "__KEEP__") patch.apiKey = body.apiKey;
  const s = saveSettings(patch);
  const { apiKey, ...safe } = s;
  return NextResponse.json({ ...safe, apiKeyMasked: mask(apiKey), hasKey: !!apiKey });
}
