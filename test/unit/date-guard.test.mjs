/** 日期守卫：模型幻觉日期一律回退到明天 */
import test from "node:test";
import assert from "node:assert/strict";
import { fmtDate, resolveTravelDate } from "../../src/lib/date-guard.ts";

const NOW = new Date(2026, 11, 28, 10, 0, 0); // 2026-12-28

test("fmtDate：零填充", () => {
  assert.equal(fmtDate(new Date(2026, 0, 5)), "2026-01-05");
  assert.equal(fmtDate(NOW), "2026-12-28");
});

test("resolveTravelDate：今天到 +30 天内采信", () => {
  assert.equal(resolveTravelDate("2026-12-28", NOW), "2026-12-28"); // 今天
  assert.equal(resolveTravelDate("2026-12-29", NOW), "2026-12-29"); // 明天
  assert.equal(resolveTravelDate("2027-01-27", NOW), "2027-01-27"); // +30 天
});

test("resolveTravelDate：过去/超远/格式错 → 明天", () => {
  const tomorrow = "2026-12-29";
  assert.equal(resolveTravelDate("2020-01-01", NOW), tomorrow); // 过去
  assert.equal(resolveTravelDate("2027-01-28", NOW), tomorrow); // +31 天
  assert.equal(resolveTravelDate("", NOW), tomorrow);
  assert.equal(resolveTravelDate("2026/12/30", NOW), tomorrow); // 斜杠
  assert.equal(resolveTravelDate("2026-1-30", NOW), tomorrow); // 不零填充
  assert.equal(resolveTravelDate("明天", NOW), tomorrow);
  assert.equal(resolveTravelDate("20261230", NOW), tomorrow);
});
