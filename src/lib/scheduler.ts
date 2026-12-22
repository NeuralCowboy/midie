import { getSettings } from "./db";
import { runDream } from "./dream";

declare global {
  // eslint-disable-next-line no-var
  var __midieSchedulerStarted: boolean | undefined;
}

interface CronLike {
  schedule(expression: string, func: () => void): unknown;
}

export function startScheduler() {
  if (globalThis.__midieSchedulerStarted) return;
  globalThis.__midieSchedulerStarted = true;
  import("node-cron")
    .then((mod) => {
      // 兼容 CJS/ESM 两种打包形态：mod.cron.schedule 或 mod.schedule
      const m = mod as unknown as { cron?: CronLike; schedule?: CronLike["schedule"] };
      const sched = m.cron?.schedule?.bind(m.cron) ?? m.schedule;
      if (typeof sched !== "function") return;
      sched("* * * * *", () => {
        try {
          const s = getSettings();
          if (!s.autoDream) return;
          const now = new Date();
          if (now.getHours() === s.dreamHour && now.getMinutes() === 0) {
            void runDream();
          }
        } catch {
          /* ignore */
        }
      });
    })
    .catch(() => {
      /* 定时器不可用时静默降级，手动做梦仍可用 */
    });
}
