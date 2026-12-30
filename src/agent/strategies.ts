import { getDb } from "../lib/db";
import { audit, clock, lengthOf, minute, probe, type Journey } from "./check";
const operators = ["前移", "后移", "均摊"] as const;
type Op = (typeof operators)[number];
type Program = Op[];
type Library = { active: Program; candidate: Program; wins: number; decision: string };
function database() {
  const d = getDb();
  d.exec(`CREATE TABLE IF NOT EXISTS schedule_library(cue TEXT PRIMARY KEY,body TEXT);
 CREATE TABLE IF NOT EXISTS schedule_evidence(id TEXT,cue TEXT,body TEXT,PRIMARY KEY(id,cue));`);
  return d;
}
export function library() {
  return database()
    .prepare("SELECT * FROM schedule_library")
    .all()
    .map((x) => ({ cue: String(x.cue), ...(JSON.parse(String(x.body)) as Library) }));
}
function execute(p: Journey, program: Program) {
  const copy = structuredClone(p);
  for (const op of program) {
    for (const d of copy.dayPlans) {
      const items = d.items;
      const indices = items.map((_, i) => i).slice(1);
      for (const i of op === "前移" ? indices.reverse() : indices) {
        const a = items[i - 1],
          b = items[i];
        const gap =
          minute(a.time) + lengthOf(a.duration) + (b.travel ?? 0) + (p.buffer ?? 0) - minute(b.time);
        if (!(gap > 0)) continue;
        const left = a.locked
          ? 0
          : Math.max(0, minute(a.time) - Math.max(minute(a.opens) || 0, minute(p.earliest) || 420));
        const right = b.locked
          ? 0
          : Math.max(0, (minute(b.closes) || 1440) - minute(b.time) - lengthOf(b.duration));
        const early = Math.min(left, op === "均摊" ? Math.ceil(gap / 2) : op === "前移" ? gap : 0);
        const late = Math.min(right, gap - early);
        if (early) a.time = clock(minute(a.time) - early);
        if (late) b.time = clock(minute(b.time) + late);
      }
    }
  }
  return probe(copy).plan;
}
export function schedule(p: Journey, learned: boolean, id?: string) {
  const base = probe(p, learned);
  if (!base.trials[0].errors.some((x) => x.includes("前一项冲突"))) return base;
  const cue = p.deadline ? "换场冲突且需赶车" : "换场冲突";
  const d = database();
  const s: Library = library().find((x) => x.cue === cue) ?? {
    active: [],
    candidate: [],
    wins: 0,
    decision: "",
  };
  const programs: Program[] = [
    s.active,
    ...operators.map((op) => [op]),
    ...operators.flatMap((op) =>
      [s.active, s.candidate].filter((a) => a.length && a.length < 4).map((a) => [...a, op])
    ),
  ];
  const stops = (x: Journey) => x.dayPlans.flatMap((day) => day.items);
  const orig = stops(p);
  const score = (x: Journey) => {
    const a = audit(x);
    if (a.errors.length || a.unknown.length > base.trials[0].unknown.length) return null;
    const shifts = stops(x).map((item, i) => Math.abs(minute(item.time) - minute(orig[i].time)));
    return Math.max(...shifts) + shifts.reduce((v, n) => v + n, 0);
  };
  const baseline = score(base.plan);
  const trials = programs
    .filter((a, i) => a.length && programs.findIndex((b) => String(a) === String(b)) === i)
    .map((program) => {
      const plan = execute(p, program);
      return { program, plan, loss: score(plan) };
    });
  const current = trials.find((x) => String(x.program) === String(s.active));
  const active = !!current && current.loss !== null && (baseline === null || current.loss < baseline);
  const winner = trials.filter((x) => x.loss !== null).sort((a, b) => a.loss! - b.loss!)[0];
  if (id && !d.prepare("SELECT 1 FROM schedule_evidence WHERE id=? AND cue=?").get(id, cue)) {
    if (current && baseline !== null && (current.loss === null || current.loss > baseline)) {
      s.active = [];
      s.candidate = [];
      s.wins = 0;
      s.decision = "已撤回退化策略";
    } else if (
      winner &&
      (baseline === null || winner.loss! < baseline) &&
      (!active || winner.loss! < current!.loss!)
    ) {
      s.wins = String(s.candidate) === String(winner.program) ? s.wins + 1 : 1;
      s.candidate = winner.program;
      s.decision = "首次胜出，继续验证";
      if (s.wins >= 2) {
        s.active = s.candidate;
        s.candidate = [];
        s.wins = 0;
        s.decision = "两趟独立行程胜出，后续自动使用";
      }
    } else {
      s.candidate = [];
      s.wins = 0;
      s.decision = active ? "复用成功" : "沿用基础排程";
    }
    d.prepare("INSERT INTO schedule_evidence VALUES(?,?,?)").run(
      id,
      cue,
      JSON.stringify({
        baseline,
        trials: trials.map(({ program, loss }) => ({ program, loss })),
        decision: s.decision,
      })
    );
    d.prepare("INSERT OR REPLACE INTO schedule_library VALUES(?,?)").run(cue, JSON.stringify(s));
  }
  if (!active) return base;
  return {
    ...base,
    plan: current!.plan,
    learned: true,
    best: base.trials.length,
    trials: [
      ...base.trials,
      { name: "跨行程复用 · " + current!.program.join(" → "), ...audit(current!.plan) },
    ],
  };
}
