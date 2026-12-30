import { control } from "@/agent/evolution";
import { toggle } from "@/agent/horizon";
import { transition, commit, preview, load, review, reflect } from "@/agent/store";
import { generateItinerary } from "@/lib/planner";
import { getDb } from "@/lib/db";
import { searchWeb } from "@/lib/web";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  try {
    const d = getDb();
    d.exec("CREATE TABLE IF NOT EXISTS trip_jobs(id TEXT PRIMARY KEY,args TEXT)");
    return Response.json(
      id
        ? load(id)
        : {
            plans: d.prepare("SELECT id,title FROM plans ORDER BY rowid DESC").all(),
            jobs: d.prepare("SELECT id FROM trip_jobs WHERE id NOT IN (SELECT id FROM plans)").all(),
          }
    );
  } catch {
    return Response.json({ error: "无法打开该版本，请查看原聊天卡片" }, { status: 400 });
  }
}
export async function POST(req: Request) {
  try {
    if (!req.headers.get("content-type")?.includes("application/json")) throw Error("需要 JSON");
    const { action, id, v, plan, restore, city, days, notes, deep, q, event, value, kind, revision, enable } =
      await req.json();
    if (action === "create" || action === "resume") {
      const a =
        action === "resume"
          ? JSON.parse(String(getDb().prepare("SELECT args FROM trip_jobs WHERE id=?").get(id)?.args))
          : { city, days, notes, deep: deep === "on" };
      const result = await generateItinerary(a, action === "resume" ? id : undefined);
      return Response.json(load(result.id));
    }
    if (action === "evolution") {
      load(id);
      control(event, revision);
      return Response.json(load(id));
    }
    if (action === "step") return Response.json(transition(id, v, event, value));
    if (action === "policy") {
      toggle(kind, revision, enable);
      return Response.json(load(id));
    }
    if (action === "search")
      return Response.json({
        results: (await searchWeb(String(q).slice(0, 120), 4)).filter((x) => /^https?:\/\//i.test(x.url)),
      });
    if (action === "reflect") {
      reflect();
      return Response.json(load(id));
    }
    if (action === "enable" || action === "disable") return Response.json(review(id, v, action === "enable"));
    if (action === "preview") return Response.json(preview(id, v, plan, restore));
    if (action === "save") return Response.json(commit(id, v, plan, restore));
    throw Error("未知操作");
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "操作失败" }, { status: 400 });
  }
}
