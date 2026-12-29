import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.chdir(mkdtempSync(join(tmpdir(), "midie-bench-")));
const { generateItinerary, getPlan } = await import("../src/lib/planner.ts");
const { CITY_SPOTS } = await import("../src/lib/museum-data.ts");
const cases = [];
for (const city of [...Object.keys(CITY_SPOTS), "武汉", "杭州"])
  for (const days of [1, 2, 3, 5, 7])
    for (const pace of ["慢", "适中", "紧凑"]) {
      const { id, itinerary: p } = await generateItinerary({ city, days, pace });
      const items = p.dayPlans.flatMap((d) => d.items);
      const overlap = p.dayPlans.some((d) =>
        d.items.some((a, i) => {
          const b = d.items[i + 1];
          const minutes = (x) => Number(x.time.slice(0, 2)) * 60 + Number(x.time.slice(3));
          return b && minutes(b) < minutes(a) + parseFloat(a.duration) * 60;
        })
      );
      const foreign = items.some((a) =>
        Object.entries(CITY_SPOTS).some(([k, v]) => k !== city && v.some((s) => s.name === a.title))
      );
      const structure =
        p.city === city &&
        p.dayPlans.length === days &&
        p.dayPlans.every((d) => d.items.length > 0) &&
        getPlan(id)?.itinerary.title === p.title;
      cases.push({
        city,
        days,
        pace,
        overlap,
        foreign,
        structure,
        concrete: items.filter((a) => CITY_SPOTS[city]?.some((s) => s.name === a.title)).length,
      });
    }
console.log(
  JSON.stringify(
    {
      total: cases.length,
      overlap: cases.filter((x) => x.overlap).length,
      foreign: cases.filter((x) => x.foreign).length,
      structure: cases.filter((x) => x.structure).length,
      concrete: cases.reduce((a, x) => a + x.concrete, 0),
      cases,
    },
    null,
    2
  )
);
if (
  cases.some((x) => x.overlap || x.foreign || !x.structure) ||
  cases.reduce((a, x) => a + x.concrete, 0) < 359
)
  throw new Error("Travel benchmark regression");
const { composePlanSummary } = await import("../src/lib/demo-brain.ts");
const { itinerary } = await generateItinerary({ city: "武汉", days: 3 });
if (!composePlanSummary(itinerary).includes("占位")) throw new Error("Missing coverage warning");
