/** Markdown 残留净化：行分类 */
import test from "node:test";
import assert from "node:assert/strict";
import { mdLine } from "../../src/lib/md.ts";

test("空行与分隔线 → gap", () => {
  assert.deepEqual(mdLine(""), { kind: "gap" });
  assert.deepEqual(mdLine("   "), { kind: "gap" });
  assert.deepEqual(mdLine("---"), { kind: "gap" });
  assert.deepEqual(mdLine("***"), { kind: "gap" });
  assert.deepEqual(mdLine("————"), { kind: "gap" });
});

test("表格分隔行 → skip；表格行 → cells", () => {
  assert.deepEqual(mdLine("|:--|:--|"), { kind: "skip" });
  assert.deepEqual(mdLine("| --- | --- |"), { kind: "skip" });
  assert.deepEqual(mdLine("| 车次 | 票价 |"), { kind: "table", cells: ["车次", "票价"] });
  assert.deepEqual(mdLine("| G1105 | ¥159 |"), { kind: "table", cells: ["G1105", "¥159"] });
});

test("引用/列表/编号/标题", () => {
  assert.deepEqual(mdLine("> 山色空蒙"), { kind: "quote", text: "山色空蒙" });
  assert.deepEqual(mdLine("- 黄鹤楼"), { kind: "bullet", text: "黄鹤楼" });
  assert.deepEqual(mdLine("· 户部巷"), { kind: "bullet", text: "户部巷" });
  assert.deepEqual(mdLine("• 江滩"), { kind: "bullet", text: "江滩" });
  assert.deepEqual(mdLine("1. 湖北省博物馆"), { kind: "num", text: "湖北省博物馆", marker: "1" });
  assert.deepEqual(mdLine("2、长沙简牍博物馆"), { kind: "num", text: "长沙简牍博物馆", marker: "2" });
  assert.deepEqual(mdLine("# 三日行程"), { kind: "head", text: "三日行程" });
  assert.deepEqual(mdLine("#### 小贴士"), { kind: "head", text: "小贴士" });
});

test("普通段落；##### 五级标题不算标题", () => {
  assert.deepEqual(mdLine("今天天气不错"), { kind: "p", text: "今天天气不错" });
  assert.deepEqual(mdLine("行尾空格   "), { kind: "p", text: "行尾空格" });
  assert.deepEqual(mdLine("##### 太深了"), { kind: "p", text: "##### 太深了" });
});
