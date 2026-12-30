import { getDb } from "../lib/db";
import { lengthOf, minute, clock, probe, audit, type Journey } from "./check";
export type EventKind = "start" | "pause" | "continue" | "finish" | "delay";
type Entry = {
  v: number;
  event: EventKind;
  label: string;
  detail: string;
  at: string;
  done: number;
  state: string;
};
export type Lesson = {
  kind: string;
  extra: number;
  before: number;
  after: number;
  tasks: number;
  count: number;
  enabled: number;
  revision: number;
};
function database() {
  const d = getDb();
  d.exec(`CREATE TABLE IF NOT EXISTS trip_events(id TEXT,v INTEGER,event TEXT,label TEXT,detail TEXT,at TEXT DEFAULT CURRENT_TIMESTAMP,done INTEGER,state TEXT,kind TEXT,offset INTEGER,PRIMARY KEY(id,v));
 CREATE TABLE IF NOT EXISTS duration_policy(kind TEXT,revision INTEGER,extra INTEGER,before INTEGER,after INTEGER,tasks INTEGER,count INTEGER,enabled INTEGER DEFAULT 0,PRIMARY KEY(kind,revision))`);
  return d;
}
export function progress(id: string) {
  const db = database();
  const events = db
    .prepare("SELECT v,event,label,detail,at,done,state FROM trip_events WHERE id=? ORDER BY v DESC")
    .all(id) as unknown as Entry[];
  const lessons = db
    .prepare("SELECT * FROM duration_policy ORDER BY rowid DESC")
    .all() as unknown as Lesson[];
  const evidence = db
    .prepare(
      "SELECT kind,count(*) n,count(distinct id) trips FROM trip_events WHERE offset IS NOT NULL GROUP BY kind"
    )
    .all();
  return { events, lessons, evidence, done: events[0]?.done || 0, state: events[0]?.state || "ready" };
}
export function advance(id: string, v: number, plan: Journey, event: EventKind, value: number) {
  const db = database();
  const history = progress(id);
  let { done, state } = history;
  const steps = plan.dayPlans.flatMap((d) => d.items.map((item) => ({ day: d.day, item })));
  const current = steps[done];
  if (!current) throw Error("旅行已结束");
  const { item, day } = current;
  const label = "第" + day + "天 · " + item.title;
  let detail = "",
    offset: number | null = null;
  if (event === "start" && state === "ready") state = "active";
  else if (event === "pause" && state === "active") state = "paused";
  else if (event === "continue" && state === "paused") state = "active";
  else if (state === "active" && (event === "finish" || event === "delay")) {
    if (!Number.isInteger(value) || value <= 0 || value > 1440) throw Error("请输入有效分钟数");
    const planned = lengthOf(item.duration);
    if (event === "finish") {
      if (minute(item.time) + value > 1440) throw Error("实际活动已跨天，请先核实开始时间");
      const prediction = (item as { estimate?: number }).estimate ?? planned;
      if (Number.isFinite(prediction)) offset = value - prediction;
      detail = "预计 " + item.duration + "，实际 " + value + " 分钟";
      item.duration = value + "分钟";
      item.locked = true;
      done++;
      if (done === steps.length) state = "complete";
    } else {
      if (item.locked || minute(item.time) + value >= 1440) throw Error("该活动已锁定或延误后跨天");
      detail = "延后 " + value + " 分钟";
      item.time = clock(minute(item.time) + value);
    }
    const local = structuredClone(plan);
    for (const d of local.dayPlans)
      for (const a of d.items)
        if (d.day !== day || a === local.dayPlans[day - 1].items[plan.dayPlans[day - 1].items.indexOf(item)])
          a.locked = true;
    const result = probe(local);
    const today = plan.dayPlans[day - 1];
    today.items.forEach((a, i) => {
      const t = result.plan.dayPlans[day - 1].items[i].time;
      if (t !== a.time) detail += " · " + a.title + " " + a.time + "→" + t;
      a.time = t;
    });
  } else throw Error("执行状态已变化，请刷新");
  db.prepare(
    "INSERT INTO trip_events(id,v,event,label,detail,done,state,kind,offset) VALUES(?,?,?,?,?,?,?,?,?)"
  ).run(id, v, event, label, detail, done, state, item.type, offset);
  return { event, detail, audit: audit(plan) };
}
export function learn() {
  const db = database();
  const rows = db
    .prepare("SELECT id,kind,offset FROM trip_events WHERE offset IS NOT NULL ORDER BY rowid")
    .all() as unknown as { id: string; kind: string; offset: number }[];
  for (const kind of new Set(rows.map((x) => x.kind))) {
    const samples = rows.filter((x) => x.kind === kind);
    const ids = [...new Set(samples.map((x) => x.id))];
    if (ids.length < 2) continue;
    const train = samples.slice(
      0,
      samples.findIndex((x) => x.id === ids.at(-1))
    );
    const test = samples.filter((x) => x.id === ids.at(-1));
    const loss = (set: typeof samples, n: number) => set.reduce((s, x) => s + Math.abs(x.offset - n), 0);
    const options = [0, 5, 10, 15, 20, 30, 45, 60];
    const extra = options.sort((a, b) => loss(train, a) - loss(train, b))[0];
    const before = loss(test, 0),
      after = loss(test, extra);
    const active = db.prepare("SELECT * FROM duration_policy WHERE kind=? AND enabled=1").get(kind);
    if (active && loss(test, Number(active.extra)) > before)
      db.prepare("UPDATE duration_policy SET enabled=0 WHERE kind=?").run(kind);
    if (!extra || after >= before || (active && after >= loss(test, Number(active.extra)))) continue;
    db.prepare(
      "INSERT OR IGNORE INTO duration_policy(kind,revision,extra,before,after,tasks,count) VALUES(?,?,?,?,?,?,?)"
    ).run(kind, samples.length, extra, before, after, ids.length, test.length);
  }
}
export function toggle(kind: string, revision: number, enable: boolean) {
  const d = database();
  const latest = d
    .prepare("SELECT COUNT(*) n FROM trip_events WHERE kind=? AND offset IS NOT NULL")
    .get(kind);
  if (enable && latest?.n !== revision) throw Error("已有新样本，请重新复盘");
  d.prepare("UPDATE duration_policy SET enabled=CASE WHEN revision=? THEN ? ELSE 0 END WHERE kind=?").run(
    revision,
    Number(enable),
    kind
  );
}
export function adapt(plan: Journey) {
  const d = database();
  const candidate = structuredClone(plan);
  const notes: string[] = [];
  for (const row of d.prepare("SELECT * FROM duration_policy WHERE enabled=1").all()) {
    for (const day of candidate.dayPlans)
      for (const item of day.items) {
        const duration = lengthOf(item.duration);
        if (
          item.type !== row.kind ||
          item.locked ||
          !Number.isFinite(duration) ||
          item.estimate !== undefined ||
          item.title.endsWith("自由漫游")
        )
          continue;
        item.estimate = duration;
        item.duration = duration + Number(row.extra) + "分钟";
        notes.push(item.title + " +" + row.extra + "分钟");
      }
  }
  if (!notes.length) return plan;
  const adapted = probe(candidate).plan;
  if (audit(adapted).errors.length) return plan;
  adapted.summary += " · 根据实际用时调整：" + notes.join("、");
  return adapted;
}
