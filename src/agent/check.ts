import type { Itinerary, PlanItem } from "../lib/planner";
import { CITY_SPOTS } from "../lib/museum-data";
export type Stop = PlanItem & {
  estimate?: number;
  locked?: boolean;
  travel?: number;
  fee?: number;
  opens?: string;
  closes?: string;
  source?: string;
  checked?: string;
  date?: string;
};
export type Journey = Omit<Itinerary, "dayPlans"> & {
  dayPlans: { day: number; theme: string; items: Stop[] }[];
  limit?: number;
  deadline?: string;
  earliest?: string;
  buffer?: number;
  station?: number;
  start?: string;
};
export function minute(t?: string) {
  return t && /^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : NaN;
}
export function lengthOf(s: string) {
  const m = /^(?:(\d+(?:\.\d+)?)\s*(?:小时|h))?\s*(?:(\d+)\s*(?:分钟|min))?$/i.exec(s.trim());
  return m ? Math.round(Number(m[1] || 0) * 60 + Number(m[2] || 0)) || NaN : NaN;
}
export const clock = (n: number) =>
  String(Math.floor(n / 60)).padStart(2, "0") + ":" + String(n % 60).padStart(2, "0");
function validDate(s: string) {
  return (
    /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().startsWith(s)
  );
}
export function shape(p: Journey, city: string, days: number) {
  const num = (x?: number) => x === undefined || (Number.isFinite(x) && x >= 0 && x <= 1e7);
  const mins = (x?: number) => x === undefined || (num(x) && Number.isInteger(x) && x <= 1440);
  if (
    !p ||
    p.city !== city ||
    p.days !== days ||
    !Number.isInteger(days) ||
    days < 1 ||
    days > 7 ||
    typeof p.title !== "string" ||
    !p.title.trim() ||
    typeof p.summary !== "string" ||
    !Array.isArray(p.dayPlans) ||
    p.dayPlans.length !== days ||
    !num(p.limit) ||
    !mins(p.buffer) ||
    !mins(p.station) ||
    (p.earliest !== undefined && !Number.isFinite(minute(p.earliest))) ||
    (p.deadline !== undefined && !Number.isFinite(minute(p.deadline))) ||
    (p.start !== undefined && !validDate(p.start))
  )
    throw Error("请检查城市、天数、日期、预算和到站时间");
  for (const [i, d] of p.dayPlans.entries()) {
    if (
      !d ||
      d.day !== i + 1 ||
      typeof d.theme !== "string" ||
      !Array.isArray(d.items) ||
      !d.items.length ||
      d.items.length > 20
    )
      throw Error("每日行程结构不完整");
    for (const a of d.items)
      if (
        !a ||
        typeof a.title !== "string" ||
        !a.title.trim() ||
        typeof a.tip !== "string" ||
        typeof a.duration !== "string" ||
        !Number.isFinite(minute(a.time)) ||
        !["museum", "spot", "food", "experience"].includes(a.type) ||
        !num(a.fee) ||
        !mins(a.travel) ||
        [a.opens, a.closes].some((t) => t !== undefined && !Number.isFinite(minute(t))) ||
        (a.source !== undefined && typeof a.source !== "string") ||
        (a.locked !== undefined && typeof a.locked !== "boolean")
      )
        throw Error("活动字段不合法，请检查时间和费用");
  }
}
export function audit(p: Journey) {
  const errors: string[] = [],
    unknown: string[] = [];
  let cost = 0,
    missing = 0;
  if (p.deadline && p.station === undefined) unknown.push("返程只检查活动结束时间，未计末段交通");
  if (!p.start) unknown.push("未指定出发日期");
  for (const d of p.dayPlans) {
    let prev = NaN;
    for (const [i, a] of d.items.entries()) {
      const name = "D" + d.day + " " + a.title;
      const start = minute(a.time),
        end = start + lengthOf(a.duration);
      if (!Number.isFinite(end)) unknown.push(name + " · 时长不明确");
      if (p.earliest && start < minute(p.earliest)) errors.push(name + " · 早于允许出发时间");
      if (end > 1440) errors.push(name + " · 跨越午夜");
      if (i && a.travel === undefined) unknown.push(name + " · 缺少前段交通时间");
      if (start < prev + (a.travel ?? 0) + (p.buffer ?? 0)) errors.push(name + " · 与前一项冲突");
      if ((a.opens && start < minute(a.opens)) || (a.closes && end > minute(a.closes)))
        errors.push(name + " · 超出开放时段");
      if (
        !a.opens ||
        !a.closes ||
        !a.source?.trim() ||
        !a.checked ||
        !(Date.now() - Date.parse(a.checked) >= 0 && Date.now() - Date.parse(a.checked) < 86400000) ||
        !p.start ||
        a.date !== p.start
      )
        unknown.push(name + " · 请核对当日开放时段和来源");
      if (a.title.endsWith("自由漫游")) unknown.push(name + " · 缺少具体地点");
      if (
        Object.entries(CITY_SPOTS).some(([k, v]) => k !== p.city && v.some((s) => s.name === a.title)) &&
        !CITY_SPOTS[p.city]?.some((s) => s.name === a.title)
      )
        errors.push(name + " · 地点可能跨城");
      if (a.fee === undefined) missing++;
      else cost += Math.round(a.fee * 100);
      prev = end;
    }
    if (d.day === p.days && p.deadline) {
      if (prev + (p.station ?? 0) + (p.buffer ?? 0) > minute(p.deadline)) errors.push("末日 · 无法按时到站");
    }
  }
  if (missing) unknown.push(missing + " 项费用未填写");
  if (p.limit !== undefined && cost > Math.round(p.limit * 100)) errors.push("已知费用超过预算");
  return { errors, unknown, cost: cost / 100 };
}
export function probe(p: Journey, learned = false) {
  function draft(forward: boolean, back: boolean) {
    const copy = structuredClone(p);
    for (const d of copy.dayPlans) {
      let end = 0;
      if (forward)
        for (const [i, a] of d.items.entries()) {
          const target = Math.max(
            minute(p.earliest) || 0,
            minute(a.opens) || 0,
            i ? end + (a.travel ?? 0) + (copy.buffer ?? 0) : 0
          );
          if (!a.locked && target > minute(a.time) && target < 1440) a.time = clock(target);
          end = minute(a.time) + lengthOf(a.duration);
        }
      if (back) {
        let max =
          p.deadline && d.day === p.days ? minute(p.deadline) - (p.station ?? 0) - (p.buffer ?? 0) : 1440;
        for (const a of [...d.items].reverse()) {
          const t = Math.min(max, a.closes ? minute(a.closes) : 1440) - lengthOf(a.duration);
          if (
            !a.locked &&
            minute(a.time) > t &&
            t >= Math.max(420, minute(p.earliest) || 0, minute(a.opens) || 0)
          )
            a.time = clock(t);
          max = minute(a.time) - (a.travel ?? 0) - (p.buffer ?? 0);
        }
      }
    }
    return copy;
  }
  const base = audit(p);
  const list = [p, draft(true, false), draft(false, true), draft(true, true)];
  const trials = list.map((x, i) => ({
    name: ["原方案", "顺排消除冲突", "返程倒排", "顺排后倒排"][i],
    ...audit(x),
  }));
  let best = 0;
  for (const i of learned ? [2, 1, 3] : [1, 2, 3]) {
    if (
      trials[i].errors.length < trials[best].errors.length &&
      trials[i].errors.every((e) => base.errors.includes(e)) &&
      trials[i].unknown.length <= base.unknown.length
    )
      best = i;
  }
  return { plan: list[best], best, trials, learned };
}
export function constraints(notes: string, budget = "") {
  const t = notes.match(
    /(?:下午|晚上|上午)?(\d{1,2})(?:[:：点时](\d{2})?)(?:分)?(?:之?前|以前)?(?:必须)?(?:抵达|到达|到)(?:.{0,8})(?:站|机场)/
  );
  const b = (budget + " " + notes).match(/(?:总预算|总额|预算上限)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*元/);
  const out: Partial<Journey> = {};
  const early = notes.match(
    /(?:不要早于|不早于|最早)(?:上午|早上)?([一二三四五六七八九十]|\d{1,2})(?:点|:00)/
  );
  if (early) {
    const hour = Number(early[1]) || "零一二三四五六七八九十".indexOf(early[1]);
    if (hour > 0 && hour < 24) out.earliest = clock(hour * 60);
  }
  if (t) {
    let h = Number(t[1]);
    if (/下午|晚上/.test(t[0]) && h < 12) h += 12;
    if (h < 24 && Number(t[2] || 0) < 60) out.deadline = clock(h * 60 + Number(t[2] || 0));
  }
  if (b && !/人均|每人/.test(budget + " " + notes)) out.limit = Number(b[1]);
  return out;
}
