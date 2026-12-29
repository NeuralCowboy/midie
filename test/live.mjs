import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.chdir(mkdtempSync(join(tmpdir(), "midie-live-")));
const { saveSettings } = await import("../src/lib/db.ts");
const { generateItinerary } = await import("../src/lib/planner.ts");
const { load } = await import("../src/agent/store.ts");
const baseUrl = process.env.MIDIE_URL,
  model = process.env.MIDIE_MODEL || "qwen4-35b-a3b";
if (!baseUrl || !model) throw Error("请设置 MIDIE_URL、MIDIE_MODEL");
saveSettings({ provider: "openai", baseUrl, model, apiKey: process.env.MIDIE_KEY || "" });
const request = globalThis.fetch;
const served = [];
globalThis.fetch = async (...args) => {
  const response = await request(...args);
  if (response.ok) served.push((await response.clone().json()).model);
  return response;
};
for (const [city, days] of [
  ["西安", 2],
  ["武汉", 3],
  ["上海", 1],
]) {
  served.length = 0;
  const start = Date.now();
  try {
    const { id } = await generateItinerary({
      city,
      days,
      notes: "喜欢历史文化，不要早于上午九点出发。最后一天16点前到站。",
      deep: true,
    });
    const r = load(id);
    console.log(
      JSON.stringify({
        model, served,
        city,
        days,
        ms: Date.now() - start,
        nodes: r.nodes,
        plan: r.plan,
        report: r.audit,
      })
    );
    if (r.audit.errors.length) process.exitCode = 1;
  } catch (e) {
    console.log(JSON.stringify({ city, ms: Date.now() - start, error: String(e).slice(0, 100) }));
    process.exitCode = 1;
  }
}
