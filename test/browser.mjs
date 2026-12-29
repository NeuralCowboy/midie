import assert from "node:assert/strict";
const { chromium } = await import(process.env.MIDIE_DRIVER || "playwright-core");
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  for (const width of [1280, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 860 } });
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("http://127.0.0.1:3300/trips");
    await page.getByLabel("目的地").fill("西安");
    await page.getByText("创建行程").click();
    await page.getByText("第 1 天", { exact: false }).first().waitFor();
    await page.getByLabel("总预算").fill("500");
    await page.locator("article summary").first().click();
    await page.getByLabel("总费用").first().fill("520");
    await page.getByText("检查并试排行程").click();
    await page.getByText("已知费用超过预算").waitFor();
    await page.getByText("确认保存为新版本").click();
    await page
      .getByText(/版本 1/)
      .first()
      .waitFor();
    await page.reload();
    await page.getByText("已知费用超过预算").waitFor();
    assert.equal(await page.getByLabel("总预算").inputValue(), "500");
    await page.getByText("查看初版").click();
    await page.getByText("确认保存为新版本").click();
    await page
      .getByText(/版本 2/)
      .first()
      .waitFor();
    assert.equal(await page.getByLabel("总预算").inputValue(), "");
    assert.equal(await page.locator(".tripscroll").evaluate((e) => e.scrollWidth > e.clientWidth + 1), false);
    assert.deepEqual(errors, []);
    console.log(width, "创建、超支、版本保存、刷新、恢复、宽度与页面异常检查通过");
    await page.close();
  }
} finally {
  await browser.close();
}
