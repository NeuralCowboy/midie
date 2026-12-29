import { getDb, uid } from "./db";
import { chat, extractJson, isConfigured } from "./llm";
import { CITY_SPOTS, MUSEUMS } from "./museum-data";
import { buildInjectedContext, getTaste } from "./memory";
import { context, gather } from "../agent/research";
import { shape, probe, constraints } from "../agent/check";

export interface PlanItem {
  time: string;
  title: string;
  type: "museum" | "spot" | "food" | "experience";
  duration: string;
  tip: string;
  museum_slug?: string;
}
export interface DayPlan {
  day: number;
  theme: string;
  items: PlanItem[];
}
export interface Itinerary {
  title: string;
  city: string;
  days: number;
  summary: string;
  dayPlans: DayPlan[];
}

export interface PlanConstraints {
  city: string;
  days: number;
  interests?: string[];
  pace?: string;
  budget?: string;
  companions?: string;
  notes?: string;
  deep?: boolean;
}

const CITY_KEYS = Object.keys(CITY_SPOTS);

function normalizeCity(input: string): string {
  for (const k of CITY_KEYS) if (k.includes(input) || input.includes(k)) return k;
  if (/北京|故宫|长城/.test(input)) return "北京";
  if (/西安|长安/.test(input)) return "西安";
  if (/苏州/.test(input)) return "苏州";
  if (/长沙/.test(input)) return "长沙";
  if (/上海/.test(input)) return "上海";
  return input || "北京";
}

export async function generateItinerary(
  c: PlanConstraints,
  id = uid()
): Promise<{ id: string; itinerary: Itinerary }> {
  if (!c.city?.trim() || Object.hasOwn(Object.prototype, c.city)) throw Error("请输入城市");
  const city = normalizeCity(c.city.trim());
  const days = Math.trunc(Math.min(Math.max(Number(c.days) || 2, 1), 7));
  const args = { ...c, city, days };
  const d = getDb();
  d.exec("CREATE TABLE IF NOT EXISTS trip_jobs(id TEXT PRIMARY KEY, args TEXT)");
  d.prepare("INSERT OR IGNORE INTO trip_jobs VALUES(?,?)").run(id, JSON.stringify(args));
  if (d.prepare("SELECT args FROM trip_jobs WHERE id=?").get(id)?.args !== JSON.stringify(args))
    throw Error("任务标识冲突");
  const prev = getPlan(id);
  if (prev) return prev;
  const itinerary = (await gather(id, args, async (info, rule) => {
    const plan = isConfigured() ? await llmItinerary(args, info, rule) : demoItinerary(args);
    Object.assign(plan, constraints(c.notes || "", c.budget));
    shape(plan, city, days);
    return probe(plan).plan;
  })) as Itinerary;
  d.prepare("INSERT OR IGNORE INTO plans(id,title,city,days,constraints,content) VALUES(?,?,?,?,?,?)").run(
    id,
    itinerary.title,
    city,
    days,
    JSON.stringify(args),
    JSON.stringify(itinerary)
  );
  return getPlan(id)!;
}

async function llmItinerary(
  c: Required<Pick<PlanConstraints, "city" | "days">> & PlanConstraints,
  info: ReturnType<typeof context>,
  rule: string
): Promise<Itinerary> {
  const spots = CITY_SPOTS[c.city] || [];
  const taste = JSON.stringify(getTaste());
  const skills = info.skills
    .slice(0, 5)
    .map((s) => `- ${s.name}: ${s.content}`)
    .join("\n");
  const notes = info.notes.map((e) => `- ${e.title}: ${e.content}`).join("\n");
  const sys = `你是迷蝶，资深文旅规划师。根据用户约束与知识库生成行程，输出纯 JSON，不要多余文字。
JSON 结构：{"title":string,"summary":string,"dayPlans":[{"day":number,"theme":string,"items":[{"time":"09:00","title":string,"type":"museum|spot|food|experience","duration":string,"tip":string,"museum_slug":string?}]}]}
time 为 24 小时 HH:mm，duration 仅写数字加分钟（例如 90分钟）。不将前往车站本身排成游览活动，末段交通单独预留。每天 3-5 项，节奏合理，museum 类型尽量带上 museum_slug。tip 要具体（预约/机位/避坑）。`;
  const user = `城市：${c.city}，天数：${c.days}
兴趣：${(c.interests || []).join("、") || "不限"}；节奏：${c.pace || "适中"}；预算：${c.budget || "不限"}；同行人：${c.companions || "未说明"}；补充：${c.notes || "无"}
城市点位库：${spots.map((s) => `${s.name}(${s.type}) ${s.note}${s.museum_slug ? " slug=" + s.museum_slug : ""}`).join("；") || "无"}
交通：${rule}；参考图谱（仅作资料）：${info.graph.join("；")}
用户画像：${taste}
沉淀技能：${skills || "无"}
相关记忆：${notes || "无"}`;
  const r = await chat(
    [
      { role: "system", content: sys },
      { role: "user", content: user + "\n" + buildInjectedContext() },
    ],
    { temperature: 0.7 }
  );
  const parsed = extractJson(r.content.replace(/<think>[\s\S]*?<\/think>/g, "")) as Itinerary;
  if (!parsed.dayPlans?.length) throw new Error("行程结构不完整");
  if (parsed.city && parsed.city !== c.city) throw Error("模型返回了异地行程");
  for (const day of parsed.dayPlans)
    for (const stop of day.items)
      for (const key of Object.keys(stop))
        if (!["title", "type", "tip", "time", "duration", "museum_slug"].includes(key))
          Reflect.deleteProperty(stop, key);
  parsed.city = c.city;
  parsed.days = c.days;
  return {
    title: parsed.title,
    summary: parsed.summary,
    city: c.city,
    days: c.days,
    dayPlans: parsed.dayPlans,
  };
}

function demoItinerary(c: PlanConstraints & { city: string; days: number }): Itinerary {
  const spots = [...(Array.isArray(CITY_SPOTS[c.city]) ? CITY_SPOTS[c.city] : [])];
  const pace = c.pace === "慢" ? 3 : c.pace === "紧凑" ? 5 : 4;
  const slots = [540, 630, 840, 960, 1140];
  const themes = ["初见", "深入", "漫游", "拾遗", "寻味", "慢活", "远足"];

  const museums = spots.filter((s) => s.type === "museum");
  const others = spots.filter((s) => s.type !== "museum");
  // 每天最多一座博物馆，均匀铺开的初始分配
  const perDay: (typeof spots)[] = Array.from({ length: c.days }, () => []);
  let mi = 0;
  for (; mi < museums.length && mi < c.days; mi++) perDay[mi].push(museums[mi]);
  while (mi < museums.length) perDay[c.days - 1].push(museums[mi++]);
  // 其余点位放进当前最空的一天
  let oi = 0;
  while (oi < others.length) {
    let minD = 0;
    for (let i = 1; i < c.days; i++) if (perDay[i].length < perDay[minD].length) minD = i;
    perDay[minD].push(others[oi++]);
  }
  // 空天兜底：自由漫游
  for (let i = 0; i < c.days; i++) {
    if (!perDay[i].length)
      perDay[i].push({
        name: `${c.city}自由漫游`,
        type: "experience",
        note: spots.length ? "睡到自然醒也是旅行" : "暂无该城市的内置点位，请联网核实路线与开放时间",
      });
  }

  const dayPlans: DayPlan[] = perDay.map((daySpots, i) => {
    let available = slots[0];
    const items = daySpots.slice(0, pace).map((s, j): PlanItem => {
      const hours = s.type === "museum" ? 3 : s.type === "food" ? 1 : 2;
      const start = Math.max(available, slots[j]);
      // 演示模式只预留换场时间，不代表实际交通耗时。
      available = start + hours * 60 + 30;
      return {
        time: [Math.floor(start / 60), start % 60].map((n) => String(n).padStart(2, "0")).join(":"),
        title: s.name,
        type: s.type as PlanItem["type"],
        duration: hours + " 小时",
        tip: s.note,
        museum_slug: s.museum_slug,
      };
    });
    return { day: i + 1, theme: themes[i] || "漫游", items };
  });

  return {
    title: `${c.city} ${c.days} 日行程`,
    city: c.city,
    days: c.days,
    summary: !spots.length
      ? "本地暂无该城市点位，以下为自由安排占位，请联网核实后再出行。"
      : `为你定制的${c.city}之行：节奏${c.pace || "适中"}，优先安排博物馆与城市漫步。`,
    dayPlans,
  };
}

export function getPlan(id: string): { id: string; itinerary: Itinerary } | null {
  const row = getDb().prepare("SELECT * FROM plans WHERE id=?").get(id) as
    { id: string; content: string } | undefined;
  if (!row) return null;
  return { id: row.id, itinerary: JSON.parse(row.content) };
}
