export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startScheduler } = await import("./lib/scheduler");
    const { seedIfNeeded } = await import("./lib/memory");
    startScheduler();
    seedIfNeeded();
  }
}
