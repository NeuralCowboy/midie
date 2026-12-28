/* 等待本地服务就绪（CI 冒烟前置）；90s 未就绪则失败 */
const t0 = Date.now();
for (;;) {
  try {
    const r = await fetch("http://localhost:3300/api/health");
    if (r.ok) {
      console.log("server up after", Math.round((Date.now() - t0) / 1000) + "s");
      process.exit(0);
    }
  } catch {
    /* 未就绪 */
  }
  if (Date.now() - t0 > 90_000) {
    console.error("server did not start within 90s");
    process.exit(1);
  }
  await new Promise((s) => setTimeout(s, 2000));
}
