import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
process.chdir(mkdtempSync(join(tmpdir(), "midie-evo-")));
const { generateItinerary } = await import("../src/lib/planner.ts");
const { transition, load } = await import("../src/agent/store.ts");
const { control } = await import("../src/agent/evolution.ts");
const { lengthOf } = await import("../src/agent/check.ts");
const rows = [];
async function trip(city, offset) {
  const { id, itinerary } = await generateItinerary({ city, days: 4 });
  const steps = itinerary.dayPlans.flatMap((d) => d.items);
  const first = steps[0];
  assert.equal(first.type, "museum");
  let r = transition(id, 0, "start", 0);
  for (const a of steps)
    r = transition(
      id,
      r.version,
      "finish",
      (a.estimate ?? lengthOf(a.duration)) + (a.type === "museum" ? offset : 0)
    );
  const e = load(id).evolution;
  rows.push({
    city,
    offset,
    predicted: lengthOf(first.duration),
    generation: e.state.generation,
    decision: e.decision,
    base: e.trials[0].loss,
    current: e.trials[1].loss,
  });
  assert.throws(() => transition(id, r.version, "finish", 10));
  return e;
}
await trip("西安", 20);
await trip("上海", 20);
const a = await trip("长沙", 20);
assert.equal(a.state.active[0].delta, 20);
await trip("北京", 20);
assert.equal(rows[3].predicted, 200);
const b = await trip("苏州", 0);
assert.equal(b.state.active.length, 0);
assert.equal(b.state.window, 4);
control("rollback", b.state.generation);
assert.throws(() => control("pause", b.state.generation));
control("pause", b.state.generation + 1);
const c = await trip("北京", 0);
assert.equal(rows.at(-1).predicted, 180);
control("resume", c.state.generation);
await trip("上海", 20);
assert.equal(rows.at(-1).predicted, 200);
console.log(JSON.stringify(rows, null, 2));
const { schedule, library } = await import("../src/agent/strategies.ts");
const plan = {
  city: "武汉",
  days: 1,
  title: "测试",
  summary: "",
  dayPlans: [
    {
      day: 1,
      theme: "测试",
      items: ["10:00", "10:30"].map((time, i) => ({
        title: "活动" + i,
        type: "spot",
        duration: "60分钟",
        time,
        tip: "",
      })),
    },
  ],
};
const times = (r) => r.plan.dayPlans[0].items.map((x) => x.time);
assert.deepEqual(times(schedule(plan, false)), ["10:00", "11:00"]);
assert.equal(library().length, 0);
for (const id of ["first", "first", "second"])
  assert.deepEqual(times(schedule(plan, false, id)), ["10:00", "11:00"]);
assert.deepEqual(library()[0].active, ["均摊"]);
assert.deepEqual(times(schedule(plan, false, "third")), ["09:45", "10:45"]);
plan.dayPlans[0].items[0].locked = true;
assert.deepEqual(times(schedule(plan, false, "fourth")), ["10:00", "11:00"]);
console.log(JSON.stringify(library()));
