import { getDb } from "../lib/db";
import { audit, probe, lengthOf, type Journey } from "./check";
type Rule = { kind: string; city: string; mode: "minutes" | "percent"; delta: number };
type Model = Rule[];
type Observation = { kind: string; city: string; base: number; actual: number };
type Trial = { name: string; model: Model; times: number[]; loss?: number };
type State = {
  generation: number;
  active: Model;
  paused: boolean;
  previous: Model;
  window: number;
  streak: number;
  pending: Model;
  decision: string;
};
const initial: State = {
  generation: 0,
  active: [],
  paused: false,
  previous: [],
  window: 12,
  streak: 0,
  pending: [],
  decision: "等待首次完成旅行",
};
function db() {
  const d = getDb();
  d.exec(`CREATE TABLE IF NOT EXISTS evolution_state(singleton INTEGER PRIMARY KEY CHECK(singleton=1),body TEXT);
 CREATE TABLE IF NOT EXISTS evolution_runs(id TEXT PRIMARY KEY,generation INTEGER,base TEXT,trials TEXT,used TEXT,decision TEXT,samples TEXT,seq INTEGER UNIQUE);`);
  return d;
}
function read(): State {
  const r = db().prepare("SELECT body FROM evolution_state").get();
  return r ? JSON.parse(String(r.body)) : structuredClone(initial);
}
function save(s: State) {
  db().prepare("INSERT OR REPLACE INTO evolution_state VALUES(1,?)").run(JSON.stringify(s));
}
export function evolution(id: string) {
  const d = db(),
    state = read();
  const run = d.prepare("SELECT used,decision,generation,trials FROM evolution_runs WHERE id=?").get(id);
  const recent = d
    .prepare("SELECT seq,decision,trials FROM evolution_runs WHERE seq IS NOT NULL ORDER BY seq DESC LIMIT 6")
    .all();
  const scores = (s: unknown) => (JSON.parse(String(s)) as Trial[]).map(({ name, loss }) => ({ name, loss }));
  return {
    state,
    used: run?.used as string | undefined,
    decision: run?.decision as string | undefined,
    trials: run ? scores(run.trials) : [],
    recent: recent.map((r) => ({
      seq: Number(r.seq),
      decision: String(r.decision),
      scores: scores(r.trials),
    })),
  };
}
export function control(op: "pause" | "resume" | "rollback", generation: number) {
  const d = db();
  d.exec("BEGIN IMMEDIATE");
  try {
    const s = read();
    if (s.generation !== generation) throw Error("策略已更新，请刷新");
    if (op === "rollback") {
      [s.active, s.previous] = [s.previous, s.active];
      s.paused = false;
    } else if (op === "pause" || op === "resume") s.paused = op === "pause";
    else throw Error("未知操作");
    s.streak = 0;
    s.pending = [];
    s.generation++;
    s.decision = op === "rollback" ? "手动切换至上一个策略" : s.paused ? "已暂停自动应用和晋级" : "已恢复";
    save(s);
    d.exec("COMMIT");
  } catch (e) {
    d.exec("ROLLBACK");
    throw e;
  }
}
function predict(base: number, r?: Rule) {
  if (!r) return base;
  const extra = r.mode === "minutes" ? r.delta : Math.round((base * r.delta) / 100);
  return base + Math.max(0, Math.min(extra, 60, Math.floor(base / 2)));
}
function fit(rows: Observation[], city: string, mode: Rule["mode"]): Model {
  const rules: Model = [];
  for (const kind of [...new Set(rows.map((x) => x.kind))].sort()) {
    const group = rows.filter((x) => x.kind === kind && (!city || x.city === city));
    if (group.length < 1) continue;
    const values = group
      .map((x) => (x.actual - x.base) * (mode === "minutes" ? 1 : 100 / x.base))
      .sort((a, b) => a - b);
    const delta = Math.min(
      mode === "minutes" ? 60 : 50,
      Math.round(values[Math.floor((values.length - 1) / 2)])
    );
    if (delta > 0) rules.push({ kind, city, mode, delta });
  }
  return rules;
}
function merge(parent: Model, edits: Model) {
  const out = parent.filter((x) => !edits.some((y) => x.city === y.city && x.kind === y.kind)).concat(edits);
  return out.sort((a, b) => a.city.localeCompare(b.city) || a.kind.localeCompare(b.kind));
}
const stops = (p: Journey) => p.dayPlans.flatMap((d) => d.items);
function execute(base: Journey, model: Model) {
  const p = structuredClone(base);
  let changed = false;
  for (const a of stops(p)) {
    const n = lengthOf(a.duration);
    if (!Number.isFinite(n) || a.locked || a.estimate !== undefined || a.title.endsWith("自由漫游")) continue;
    const m =
      model.find((r) => r.kind === a.type && r.city === p.city) ??
      model.find((r) => r.kind === a.type && !r.city);
    const value = predict(n, m);
    if (value !== n) {
      a.estimate = n;
      a.duration = value + "分钟";
      changed = true;
    }
  }
  if (!changed) return base;
  const result = probe(p).plan;
  if (audit(result).errors.length) return base;
  result.summary += " · 已按过往旅行用时调整，详见工作台";
  return result;
}
// Freeze every prediction before any actual times for this trip are available.
export function prepareEvolution(id: string, base: Journey) {
  const d = db(),
    s = read();
  const rows = d
    .prepare("SELECT samples FROM evolution_runs WHERE seq IS NOT NULL ORDER BY seq DESC LIMIT ?")
    .all(s.window)
    .flatMap((r) => JSON.parse(String(r.samples)) as Observation[]);
  const general = fit(rows, "", "minutes"),
    relative = fit(rows, "", "percent"),
    local = fit(rows, base.city, "minutes");
  const choices: [string, Model][] = [
    ["原始", []],
    ["当前", s.active],
    ["通用加时", general],
    ["比例调整", relative],
    ["城市专用", local],
    ["合并", merge(general, local)],
    ["修订当前", merge(s.active, local)],
    ["保留城市经验", merge(s.active, general)],
  ];
  const trials: Trial[] = choices.map(([name, model]) => ({
    name,
    model,
    times: stops(execute(base, model)).map((a) => lengthOf(a.duration)),
  }));
  if (s.paused) trials[1].times = trials[0].times;
  const result = s.paused ? base : execute(base, s.active);
  const used = s.paused
    ? "暂停"
    : result !== base
      ? "已应用第 " + s.generation + " 版"
      : s.active.length
        ? "未匹配或约束不允许"
        : "基础方案";
  d.prepare("INSERT INTO evolution_runs(id,generation,base,trials,used) VALUES(?,?,?,?,?)").run(
    id,
    s.generation,
    JSON.stringify(base),
    JSON.stringify(trials),
    used
  );
  return result;
}
// Called in the same transaction as the final completion event.
export function evaluateEvolution(id: string, plan: Journey) {
  const d = db(),
    s = read();
  const row = d.prepare("SELECT * FROM evolution_runs WHERE id=? AND seq IS NULL").get(id);
  if (!row) return;
  const base = JSON.parse(String(row.base)) as Journey,
    original = stops(base),
    done = stops(plan);
  const trials = JSON.parse(String(row.trials)) as Trial[];
  const samples: Observation[] = [];
  const indices: number[] = [];
  for (const [i, a] of original.entries()) {
    const b = done[i],
      n = lengthOf(a.duration);
    if (a.estimate !== undefined) continue;
    if (
      !b ||
      a.title !== b.title ||
      a.type !== b.type ||
      a.locked ||
      !Number.isFinite(n) ||
      a.title.endsWith("自由漫游")
    )
      continue;
    samples.push({ base: n, actual: lengthOf(b.duration), city: base.city, kind: a.type });
    indices.push(i);
  }
  for (const t of trials)
    t.loss = samples.reduce((v, x, j) => v + Math.abs(t.times[indices[j]] - x.actual), 0);
  const [raw, current] = trials;
  const best = trials.slice(2).sort((a, b) => a.loss! - b.loss! || a.model.length - b.model.length)[0];
  let decision = "保持当前策略";
  if (
    row.generation !== s.generation ||
    s.paused ||
    !samples.length ||
    samples.length !== original.filter((a) => a.estimate === undefined).length
  ) {
    decision = "仅记录，版本变化、暂停或样本不完整";
    samples.length = 0;
  } else {
    if (current.loss! > raw.loss!) {
      s.previous = s.active;
      s.active = [];
      s.window = 4;
      s.generation++;
      s.pending = [];
      s.streak = 0;
      decision = "当前误差高于基础，回退并缩短学习窗口";
    } else if (best.loss! < current.loss! && best.loss! < raw.loss!) {
      s.streak = JSON.stringify(best.model) === JSON.stringify(s.pending) ? s.streak + 1 : 1;
      s.pending = best.model;
      decision = best.name + " 首次胜出，等待下一趟验证";
      if (s.streak >= 2) {
        s.previous = s.active;
        s.active = best.model;
        s.generation++;
        s.window = Math.min(12, s.window + 2);
        s.streak = 0;
        s.pending = [];
        decision = best.name + " 连续两趟胜出，自动采用";
      }
    } else {
      s.streak = 0;
      s.pending = [];
    }
    s.decision = decision;
    save(s);
  }
  d.prepare(
    "UPDATE evolution_runs SET trials=?,decision=?,samples=?,seq=(SELECT COALESCE(MAX(seq),0)+1 FROM evolution_runs) WHERE id=?"
  ).run(JSON.stringify(trials), decision, JSON.stringify(samples), id);
}
