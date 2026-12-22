import { NextResponse } from "next/server";
import { activeEntries, activeSkills, getTaste } from "@/lib/memory";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    notes: activeEntries("note"),
    wiki: activeEntries("wiki"),
    context: activeEntries("context"),
    skills: activeSkills(),
    taste: getTaste(),
  });
}
