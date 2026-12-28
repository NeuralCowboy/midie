"use client";

/** 隐式行为信号上报 + 自进化脉冲。用户无感知，迷蝶默默吸收。 */
export function sendSignal(payload: Record<string, unknown>) {
  try {
    fetch("/api/signal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).catch(() => {});
  } catch {
    /* ignore */
  }
}

/** 通知小蝴蝶：自进化引擎刚刚工作了 */
export function pingEvolve() {
  window.dispatchEvent(new CustomEvent("midie-evolve"));
}
