import { schedule, library } from "./strategies";
import { evolution, evaluateEvolution } from "./evolution";
import { progress, advance, learn, type EventKind } from "./horizon";
import { CITY_SPOTS } from "../lib/museum-data";
import { getDb } from "../lib/db";
import { probe, shape, audit, type Journey } from "./check";
function db() {
  const d = getDb();
  d.exec(`CREATE TABLE IF NOT EXISTS trip_versions(id TEXT,v INTEGER,body TEXT,trace TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(id,v));
 CREATE TABLE IF NOT EXISTS task_nodes(job TEXT,node TEXT,result TEXT,PRIMARY KEY(job,node));
 CREATE TABLE IF NOT EXISTS skill_trials(id TEXT,v INTEGER,rule INTEGER,state TEXT,PRIMARY KEY(id,v));`);
  return d;
}
export function recallRule() {
  return !!db().prepare("SELECT 1 FROM skill_trials WHERE state='active' AND rule=2").get();
}
export function load(id: string, v?: number) {
  const d = db();
  const orig = d.prepare("SELECT content,constraints FROM plans WHERE id=?").get(id);
  if (!orig) throw Error("行程不存在");
  const past = d.prepare("SELECT v,created FROM trip_versions WHERE id=? ORDER BY v DESC").all(id);
  const version = v ?? Number(past[0]?.v || 0);
  const row = version
    ? d.prepare("SELECT body,trace FROM trip_versions WHERE id=? AND v=?").get(id, version)
    : null;
  if (version && !row) throw Error("版本不存在");
  const plan = JSON.parse(String(row?.body ?? orig.content)) as Journey;
  shape(plan, plan.city, plan.days);
  return {
    strategies: library(),
    history: progress(id),
    evolution: evolution(id),
    alternatives: CITY_SPOTS[plan.city] || [],
    id,
    plan,
    version,
    past,
    requirements: JSON.parse(String(orig.constraints)),
    audit: audit(plan),
    trace: row ? JSON.parse(String(row.trace)) : null,
    skills: d.prepare("SELECT * FROM skill_trials WHERE id=?").all(id),
    nodes: d.prepare("SELECT node FROM task_nodes WHERE job=?").all(id),
  };
}
export function preview(id: string, v: number, p: Journey, restore?: number, record = false) {
  const current = load(id);
  if (current.version !== v) throw Error("版本已经更新，请刷新后再操作");
  const old = current.plan;
  if (restore !== undefined) p = load(id, restore).plan;
  shape(p, old.city, old.days);
  const done = current.history.done;
  const previous = old.dayPlans.flatMap((d) => d.items).slice(0, done);
  const next = p.dayPlans.flatMap((d) => d.items).slice(0, done);
  if (JSON.stringify(previous) !== JSON.stringify(next)) throw Error("已完成活动不可覆盖");
  for (const [i, d] of old.dayPlans.entries()) {
    if (p.dayPlans[i].items.length !== d.items.length) throw Error("不允许静默增删活动");
    for (const [j, a] of d.items.entries()) {
      const b = p.dayPlans[i].items[j];
      if (a.locked && old.start !== p.start) throw Error("改期前请先解锁已固定的活动");
      if (a.locked && JSON.stringify({ ...a, locked: false }) !== JSON.stringify({ ...b, locked: false }))
        throw Error("请先单独保存解锁操作");
      if (restore === undefined) {
        if (old.start !== p.start && a.source === b.source) {
          delete b.source;
        }
        if (a.title !== b.title) {
          const next = p.dayPlans[i].items[j + 1];
          if (next?.locked && next.travel !== undefined) throw Error("下一项已锁定，无法重算交通，请先解锁");
          if (next) delete next.travel;
          if (i === p.days - 1 && j === d.items.length - 1) delete p.station;
        }

        b.date = a.date;
        b.checked = a.checked;
        if (
          a.title !== b.title ||
          a.source !== b.source ||
          a.opens !== b.opens ||
          a.closes !== b.closes ||
          old.start !== p.start
        ) {
          b.date = p.start;
          b.checked = new Date().toISOString();
        }
      }
    }
  }
  if (restore !== undefined) return { plan: p, best: 0, trials: [], learned: false, audit: audit(p) };
  const result = evolution(id).state.paused
    ? probe(p, !!p.deadline && recallRule())
    : schedule(p, !!p.deadline && recallRule(), record ? id : undefined);
  return { ...result, audit: audit(result.plan) };
}
export function commit(id: string, v: number, p: Journey, restore?: number) {
  const d = db();
  d.exec("BEGIN IMMEDIATE");
  try {
    const { plan, ...trace } = preview(id, v, p, restore, true);
    d.prepare("INSERT INTO trip_versions(id,v,body,trace) VALUES(?,?,?,?)").run(
      id,
      v + 1,
      JSON.stringify(plan),
      JSON.stringify(trace)
    );
    d.exec("COMMIT");
  } catch (e) {
    d.exec("ROLLBACK");
    throw e;
  }
  return load(id);
}
export function reflect() {
  learn();
  const d = db();
  for (const r of d
    .prepare(
      "SELECT id,v,trace,body FROM trip_versions WHERE NOT EXISTS (SELECT 1 FROM skill_trials s WHERE s.id=trip_versions.id AND s.v=trip_versions.v)"
    )
    .all()) {
    const t = JSON.parse(String(r.trace));
    const p = JSON.parse(String(r.body)) as Journey;
    if (
      t.best === 2 &&
      p.station !== undefined &&
      t.trials[0].errors.includes("末日 · 无法按时到站") &&
      !t.audit.errors.length
    )
      d.prepare("INSERT OR IGNORE INTO skill_trials VALUES(?,?,2,'candidate')").run(r.id, r.v);
  }
}
export function review(id: string, v: number, activate: boolean) {
  const d = db();
  const x = load(id, v);
  if (activate) {
    const sample = structuredClone(x.plan);
    const last = sample.dayPlans.at(-1)!.items.at(-1)!;
    if (last.locked) throw Error("锁定末项无法回放");
    last.time = "23:59";
    const result = probe(sample, true);
    if (result.best !== 2 || audit(result.plan).errors.length) throw Error("回放未通过");
  }
  if (
    !d
      .prepare("UPDATE skill_trials SET state=? WHERE id=? AND v=?")
      .run(activate ? "active" : "disabled", id, v).changes
  )
    throw Error("无可用经验");
  return load(id);
}

export function transition(id: string, v: number, event: EventKind, value: number) {
  const d = db();
  d.exec("BEGIN IMMEDIATE");
  try {
    const current = load(id);
    if (current.version !== v) throw Error("版本已经更新，请刷新");
    const trace = advance(id, v + 1, current.plan, event, value);
    d.prepare("INSERT INTO trip_versions(id,v,body,trace) VALUES(?,?,?,?)").run(
      id,
      v + 1,
      JSON.stringify(current.plan),
      JSON.stringify(trace)
    );
    if (event === "finish" && progress(id).state === "complete") evaluateEvolution(id, current.plan);
    d.exec("COMMIT");
  } catch (e) {
    d.exec("ROLLBACK");
    throw e;
  }
  return load(id);
}
