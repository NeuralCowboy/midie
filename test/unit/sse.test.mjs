/** SSE 逐行解析：完整事件、半行留存、[DONE] 与坏行跳过 */
import test from "node:test";
import assert from "node:assert/strict";
import { sseLines } from "../../src/lib/llm.ts";

test("多个完整事件", () => {
  const { rest, events } = sseLines('data: {"a":1}\n\ndata: {"b":2}\n\n');
  assert.deepEqual(events, [{ a: 1 }, { b: 2 }]);
  assert.equal(rest, "");
});

test("半行留存到下一次", () => {
  const r1 = sseLines('data: {"a":1}\ndata: {"b":');
  assert.deepEqual(r1.events, [{ a: 1 }]);
  assert.equal(r1.rest, 'data: {"b":');
  const r2 = sseLines(r1.rest + "2}\n\n");
  assert.deepEqual(r2.events, [{ b: 2 }]);
});

test("[DONE] 与非 data 行忽略", () => {
  const { events, rest } = sseLines('event: message\ndata: [DONE]\n: keep-alive 注释\ndata: {"c":3}\n');
  assert.deepEqual(events, [{ c: 3 }]);
  assert.equal(rest, "");
});

test("坏 JSON 跳过不抛错", () => {
  const { events } = sseLines('data: {broken\n\ndata: {"ok":true}\n\n');
  assert.deepEqual(events, [{ ok: true }]);
});

test("空输入", () => {
  const { events, rest } = sseLines("");
  assert.deepEqual(events, []);
  assert.equal(rest, "");
});
