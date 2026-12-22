import { getDb, uid } from "./db";
import { chat, extractJson, isConfigured } from "./llm";
import { CITY_SPOTS, MUSEUMS } from "./museum-data";
import { activeSkills, buildInjectedContext, getTaste, searchMemory } from "./memory";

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

export async function generateItinerary(c: PlanConstraints): Promise<{ id: string; itinerary: Itinerary }> {
  const city = normalizeCity(String(c.city || "北京"));
  const days = Math.min(Math.max(Number(c.days) || 2, 1), 7);
  let itinerary: Itinerary;
  if (isConfigured()) {
    itinerary = await llmItinerary({ ...c, city, days });
  } else {
    itinerary = demoItinerary({ ...c, city, days });
  }
  const id = uid();
  getDb()
    .prepare(
      "INSERT INTO plans(id, title, city, days, constraints, content) VALUES(?,?,?,?,?,?)"
    )
    .run(id, itinerary.title, city, days, JSON.stringify(c), JSON.stringify(itinerary));
  return { id, itinerary };
}

async function llmItinerary(c: Required<Pick<PlanConstraints, "city" | "days">> & PlanConstraints): Promise<Itinerary> {
  const spots = CITY_SPOTS[c.city] || [];
  const taste = JSON.stringify(getTaste());
  const skills = activeSkills()
    .slice(0, 5)
    .map((s) => `- ${s.name}: ${s.content}`)
    .join("\n");
  const notes = searchMemory(c.city + " " + (c.interests?.join(" ") || ""), 4)
    .map((e) => `- ${e.title}: ${e.content}`)
    .join("\n");
  const sys = `你是迷蝶，资深文旅规划师。根据用户约束与知识库生成行程，输出纯 JSON，不要多余文字。
JSON 结构：{"title":string,"summary":string,"dayPlans":[{"day":number,"theme":string,"items":[{"time":"09:00","title":string,"type":"museum|spot|food|experience","duration":string,"tip":string,"museum_slug":string?}]}]}
每天 3-5 项，节奏合理，museum 类型尽量带上 museum_slug。tip 要具体（预约/机位/避坑）。`;
  const user = `城市：${c.city}，天数：${c.days}
兴趣：${(c.interests || []).join("、") || "不限"}；节奏：${c.pace || "适中"}；预算：${c.budget || "不限"}；同行人：${c.companions || "未说明"}；补充：${c.notes || "无"}
城市点位库：${spots.map((s) => `${s.name}(${s.type}) ${s.note}${s.museum_slug ? " slug=" + s.museum_slug : ""}`).join("；") || "无"}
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
  const parsed = extractJson(r.content) as Itinerary;
  if (!parsed.dayPlans?.length) throw new Error("行程结构不完整");
  parsed.city = c.city;
  parsed.days = c.days;
  return parsed;
}

function demoItinerary(c: PlanConstraints & { city: string; days: number }): Itinerary {
  const spots = [...(CITY_SPOTS[c.city] || CITY_SPOTS["北京"])];
  const pace = c.pace === "慢" ? 3 : c.pace === "紧凑" ? 5 : 4;
  const slots = ["09:00", "10:30", "14:00", "16:00", "19:00"];
  const themes = ["初见", "深入", "漫游", "拾遗", "寻味", "慢活", "远足"];

  const museums = spots.filter((s) => s.type === "museum");
  const others = spots.filter((s) => s.type !== "museum");
  // 每天最多一座博物馆，均匀铺开的初始分配
  const perDay: typeof spots[] = Array.from({ length: c.days }, () => []);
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
      perDay[i].push({ name: `${c.city}自由漫游`, type: "experience", note: "睡到自然醒也是旅行" });
  }

  const dayPlans: DayPlan[] = perDay.slice(0, c.days).map((daySpots, i) => ({
    day: i + 1,
    theme: themes[i] || "漫游",
    items: daySpots.slice(0, pace).map((s, j) => ({
      time: slots[j] || "19:00",
      title: s.name,
      type: s.type as PlanItem["type"],
      duration: s.type === "museum" ? "3 小时" : s.type === "food" ? "1 小时" : "2 小时",
      tip: s.note,
      museum_slug: s.museum_slug,
    })),
  }));

  return {
    title: `${c.city} ${c.days} 日行程`,
    city: c.city,
    days: c.days,
    summary: `为你定制的${c.city}之行：节奏${c.pace || "适中"}，优先安排博物馆与城市漫步。`,
    dayPlans,
  };
}

export function getPlan(id: string): { id: string; itinerary: Itinerary } | null {
  const row = getDb().prepare("SELECT * FROM plans WHERE id=?").get(id) as
    | { id: string; content: string }
    | undefined;
  if (!row) return null;
  return { id: row.id, itinerary: JSON.parse(row.content) };
}
