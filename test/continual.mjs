import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
process.chdir(mkdtempSync(join(tmpdir(), "midie-stream-")));
const { generateItinerary } = await import("../src/lib/planner.ts");
const { transition, load, reflect } = await import("../src/agent/store.ts");
const { toggle } = await import("../src/agent/horizon.ts");
const { lengthOf } = await import("../src/agent/check.ts");
const rows = [];
for (const [i, actual] of [200, 205, 200, 195, 205, 200, 180, 180, 180, 180, 180, 180].entries()) {
  const city = ["北京", "西安", "上海", "长沙", "苏州"][i % 5];
  const { id, itinerary } = await generateItinerary({ city, days: 4 });
  const first = itinerary.dayPlans[0].items[0];
  assert.equal(first.type, "museum");
  const predicted = lengthOf(first.duration);
  let r = transition(id, 0, "start", 0);
  const steps = itinerary.dayPlans.flatMap((day) => day.items);
  for (const [j, item] of steps.entries()) {
    if (j === 2) {
      r = transition(id, r.version, "pause", 0);
      r = transition(id, load(id).version, "continue", 0);
    }
    r = transition(id, r.version, "finish", j === 0 ? actual : lengthOf(item.duration));
  }
  assert.equal(r.history.state, "complete");
  assert.equal(r.history.done, steps.length);
  reflect();
  const policy = load(id).history.lessons.find((l) => l.kind === "museum");
  if (
    policy &&
    policy.revision === Number(load(id).history.evidence.find((x) => x.kind === "museum").n) &&
    !policy.enabled
  )
    toggle("museum", policy.revision, true);
  rows.push({
    city,
    actual,
    predicted,
    baseError: Math.abs(180 - actual),
    error: Math.abs(predicted - actual),
    done: r.history.done,
  });
}
console.log(JSON.stringify(rows, null, 2));
assert(rows.some(row => row.predicted > 180))
assert.equal(rows.at(-1).predicted,180)
assert(rows.reduce((total,row)=>total+row.error,0)<rows.reduce((total,row)=>total+row.baseError,0))
