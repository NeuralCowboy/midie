import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
process.chdir(mkdtempSync(join(tmpdir(), "midie-live-evo-")));
const { saveSettings } = await import("../src/lib/db.ts");
const { generateItinerary } = await import("../src/lib/planner.ts");
const { transition } = await import("../src/agent/store.ts");
const { lengthOf, audit } = await import("../src/agent/check.ts");
const model = "qwen4-35b-a3b";
assert(process.env.MIDIE_URL);
saveSettings({ provider: "openai", baseUrl: process.env.MIDIE_URL, model, apiKey: "" });
const request = globalThis.fetch;
let calls = 0;
globalThis.fetch = async (...args) => {
  const r = await request(...args);
  assert.equal((await r.clone().json()).model, model);
  calls++;
  return r;
};
for (const city of ["北京", "上海", "长沙", "西安", "苏州", "南京"]) {
  const start = Date.now();
  const { id, itinerary } = await generateItinerary({
    city,
    days: 1,
    notes: "安排上午参观一座博物馆，午饭和一个下午景点。活动间留出一小时，晚六点结束。",
  });
  const steps = itinerary.dayPlans.flatMap((d) => d.items);
  let r = transition(id, 0, "start", 0);
  for (const a of steps) r = transition(id, r.version, "finish", (a.estimate ?? lengthOf(a.duration)) + 15);
  console.log(
    JSON.stringify({
      city,
      model,
      calls,
      ms: Date.now() - start,
      errors: audit(itinerary).errors,
      steps: steps.map((a) => [a.type, a.estimate, lengthOf(a.duration)]),
      used: r.evolution.used,
      decision: r.evolution.decision,
      scores: r.evolution.trials,
    })
  );
}
assert(calls >= 6);
