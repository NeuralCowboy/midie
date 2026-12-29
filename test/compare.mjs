import { audit, probe } from "../src/agent/check.ts";
import assert from "node:assert/strict";
const counts = {
  total: 0,
  raw: 0,
  forward: 0,
  back: 0,
  combined: 0,
  selected: 0,
  unsafe: 0,
  infeasible: 0,
  wrongDecision: 0,
};
for (const first of [540, 570, 600, 630, 660])
  for (const gap of [30, 90, 120, 150, 180])
    for (const limit of ["12:00", "13:00", "15:00", "18:00"])
      for (const lock of [true, false]) {
        const t = (n) => String(Math.floor(n / 60)).padStart(2, "0") + ":" + String(n % 60).padStart(2, "0");
        const stop = (start, locked) => ({
          title: "测试活动",
          time: t(start),
          duration: "90分钟",
          travel: 30,
          locked,
        });
        const p = {
          city: "武汉",
          days: 1,
          deadline: limit,
          station: 30,
          dayPlans: [{ day: 1, items: [stop(first, lock), stop(first + gap, false)] }],
        };
        const r = probe(p);
        counts.total++;
        const earliestArrival = (lock ? first : 420) + 90 + 30 + 90 + 30;
        const feasible = earliestArrival <= parseInt(limit) * 60;
        if (!feasible) counts.infeasible++;
        if (feasible !== (audit(r.plan).errors.length === 0)) counts.wrongDecision++;
        for (const [i, name] of ["raw", "forward", "back", "combined"].entries())
          if (!r.trials[i].errors.length) counts[name]++;
        if (!audit(r.plan).errors.length) counts.selected++;
        if (lock && r.plan.dayPlans[0].items[0].time !== t(first)) counts.unsafe++;
      }
console.log(JSON.stringify(counts));
assert.equal(counts.unsafe, 0);
assert(counts.selected > counts.raw);

assert.equal(counts.wrongDecision, 0);
