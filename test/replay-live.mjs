import { readFileSync } from "node:fs";
import { probe, audit, minute, lengthOf } from "../src/agent/check.ts";
import assert from "node:assert/strict";
for (const path of process.argv.slice(2)) {
  for (const line of readFileSync(path, "utf8").trim().split("\n").filter(Boolean)) {
    const x = JSON.parse(line);
    if (!x.plan) {
      console.log(JSON.stringify({ city: x.city, error: x.error }));
      continue;
    }
    const p = structuredClone(x.plan);
    assert.equal(p.deadline, "16:00");
    assert.equal(p.earliest, "09:00");
    assert.equal(p.dayPlans.length, x.days);
    assert(x.served.every((m) => m === "qwen4-35b-a3b"));
    const last = p.dayPlans.at(-1).items.at(-1);
    const slack = 960 - minute(last.time) - lengthOf(last.duration);
    const includesTransfer = /前往车站|返程交通|抵达车站|前往.*火车站/.test(last.title);
    if (includesTransfer && p.dayPlans.at(-1).items.length > 1) {
      p.dayPlans.at(-1).items.pop();
    }
    p.station = 45;
    for (const day of p.dayPlans) for (const item of day.items.slice(1)) item.travel = 30;
    const original = audit(p);
    const normal = probe(p),
      learned = probe(p, true);
    console.log(
      JSON.stringify({
        path,
        city: x.city,
        ms: x.ms,
        calls: x.served.length,
        tokens: x.usage?.reduce((s, u) => s + u.total_tokens, 0),
        slack, includesTransfer,
        errors: x.report.errors,
        unknown: x.report.unknown.length,
        stressBefore: original.errors.length,
        stressAfter: audit(normal.plan).errors.length,
        withRule: audit(learned.plan).errors.length,
        changed: JSON.stringify(normal.plan) !== JSON.stringify(learned.plan),
      })
    );
  }
}
