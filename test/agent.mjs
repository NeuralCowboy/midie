import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
process.chdir(mkdtempSync(join(tmpdir(), "midie-agent-")));
const { audit, shape, probe } = await import("../src/agent/check.ts");
const { generateItinerary } = await import("../src/lib/planner.ts");
const { load, commit, preview, review, reflect, recallRule } = await import("../src/agent/store.ts");
const { gather } = await import("../src/agent/research.ts");
const { getDb } = await import("../src/lib/db.ts");
const { id } = await generateItinerary({ city: "西安", days: 1 });
const sample = () => load(id, 0).plan;
test("校验天数、时间和金额", () => {
  for (const patch of [{ time: "27:00" }, { fee: -1 }, { travel: 1.2 }]) {
    const x = sample();
    Object.assign(x.dayPlans[0].items[0], patch);
    assert.throws(() => shape(x, "西安", 1));
  }
  assert.throws(() => shape(sample(), "北京", 1));
  assert.throws(() => shape(sample(), "西安", 2));
});
test("费用缺失和超支分别提示", () => {
  const x = sample();
  x.limit = 35;
  x.dayPlans[0].items[0].fee = 35.01;
  const r = audit(x);
  assert.equal(r.cost, 35.01);
  assert(r.errors.includes("已知费用超过预算"));
  assert(r.unknown.some((s) => s.includes("费用")));
});
test("开放时段、异地、缺少交通", () => {
  const x = sample();
  Object.assign(x.dayPlans[0].items[0], { opens: "11:00", title: "景山公园万春亭" });
  const r = audit(x);
  assert(r.errors.some((s) => s.includes("跨城")));
  assert(r.errors.some((s) => s.includes("开放")));
  assert(r.unknown.some((s) => s.includes("交通")));
});
test("锁定活动禁止篡改、旧版本拒绝、历史恢复", () => {
  const x = sample();
  x.dayPlans[0].items[0].locked = true;
  commit(id, 0, x);
  assert.throws(() => commit(id, 0, x), /更新/);
  x.dayPlans[0].items[0].time = "11:30";
  assert.throws(() => commit(id, 1, x), /解锁/);
  assert.equal(load(id).version, 1);
  commit(id, 1, x, 0);
  assert.deepEqual(load(id).plan, sample());
});
test("显式冲突可修复，锁定项不动", () => {
  const p = sample();
  const a = p.dayPlans[0].items;
  a[1].time = "09:01";
  a[0].locked = true;
  const out = probe(p);
  assert(out.best === 1);
  assert.equal(out.plan.dayPlans[0].items[0].time, "09:00");
  assert.equal(out.trials[1].errors.length, 0);
});
test("末段倒排、复盘、审批、跨旅行启用和停用", async () => {
  const { id } = await generateItinerary({ city: "上海", days: 7 });
  const x = load(id).plan;
  const last = x.dayPlans.at(-1).items.at(-1);
  last.time = "15:00";
  last.duration = "2 小时";
  x.deadline = "16:00";
  x.station = 60;
  assert.equal(preview(id, 0, x).best, 2);
  commit(id, 0, x);
  reflect();
  reflect();
  assert.equal(load(id).skills.length, 1);
  assert(!recallRule());
  review(id, 1, true);
  assert(recallRule());
  const another = await generateItinerary({ city: "北京", days: 2 });
  const plan = load(another.id).plan;
  plan.deadline = "20:00";
  assert(preview(another.id, 0, plan).learned);
  review(id, 1, false);
  assert(!recallRule());
});
test("规划中断后重用检查点，成功节点不重跑", async () => {
  const c = { city: "苏州", days: 1 };
  await assert.rejects(
    gather("resume", c, async () => {
      throw Error("断线");
    })
  );
  const count = () => getDb().prepare("SELECT COUNT(*) n FROM task_nodes WHERE job='resume'").get().n;
  assert.equal(count(), 4);
  await gather("resume", c, async () => 42);
  assert.equal(count(), 5);
  assert.equal(await gather("resume", c, async () => 0), 42);
});
test("相同请求标识只生成一份，拒绝混用参数", async () => {
  const c = { city: "长沙", days: 2 };
  const a = await generateItinerary(c, "same");
  assert.deepEqual(await generateItinerary(c, "same"), a);
  await assert.rejects(generateItinerary({ ...c, days: 3 }, "same"));
});
test("明确到站和总预算可提取，人均不可当总额", async () => {
  const { constraints } = await import("../src/agent/check.ts");
  assert.deepEqual(constraints("最后一天16点前到站。总预算 2000元"), { deadline: "16:00", limit: 2000 });
  assert.deepEqual(constraints("下午4:15之前到达武汉站", "人均预算500元"), { deadline: "16:15" });
});
test("替换地点后旧路程不可复用", () => {
  const p = sample();
  p.dayPlans[0].items[0].title = "新地点";
  p.dayPlans[0].items[1].travel = 15;
  assert.equal(preview(id, 2, p).plan.dayPlans[0].items[1].travel, undefined);
});
test("联网资料与明确规划请求同时出现时生成行程", async () => {
  const { chat } = await import("../src/lib/llm.ts");
  const r = await chat(
    [
      { role: "system", content: "【联网检索】西安" },
      { role: "user", content: "帮我规划西安2天的行程" },
    ],
    { tools: [{ name: "generate_itinerary" }] }
  );
  assert.equal(r.toolCall.name, "generate_itinerary");
});
test("开馆前顺延，闭馆前倒排，保留休息时间", () => {
  const p = sample();
  const items = p.dayPlans[0].items;
  items.splice(2);
  Object.assign(items[0], { time: "08:00", duration: "1小时", opens: "10:00" });
  Object.assign(items[1], { time: "16:00", duration: "1小时", closes: "15:00", travel: 45 });
  p.earliest = "09:00";
  const r = probe(p);
  assert.deepEqual(
    r.plan.dayPlans[0].items.map((a) => a.time),
    ["10:00", "14:00"]
  );
  assert.deepEqual(audit(r.plan).errors, []);
});
test("模型返程超时仅纠正一次，纠正失败仍交付带冲突提示的草稿", async () => {
  const { saveSettings } = await import("../src/lib/db.ts");
  const original = globalThis.fetch;
  saveSettings({ provider: "openai", baseUrl: "http://localhost:8000/v1", model: "fixture" });
  try {
    for (const fixed of [true, false]) {
      let calls = 0;
      globalThis.fetch = async () => {
        calls++;
        const p = sample();
        const item = p.dayPlans[0].items[0];
        p.dayPlans[0].items = [
          {
            ...item,
            duration: fixed && calls === 2 ? "1小时" : "10小时",
            time: fixed && calls === 2 ? "09:00" : "18:00",
          },
        ];
        return Response.json({ choices: [{ message: { content: JSON.stringify(p) } }] });
      };
      const out = await generateItinerary({ city: "西安", days: 1, notes: "最后一天16点前到站" });
      assert.equal(calls, 2);
      assert.equal(out.itinerary.summary.startsWith("待调整"), !fixed);
      assert.equal(load(out.id).audit.errors.includes("末日 · 无法按时到站"), !fixed);
    }
  } finally {
    globalThis.fetch = original;
    saveSettings({ provider: "demo" });
  }
});
test("跨天暂停、恢复和延误仅移动当日未完成项", async () => {
  const { transition } = await import("../src/agent/store.ts");
  const { id } = await generateItinerary({ city: "北京", days: 2 });
  let r = transition(id, 0, "start", 0);
  const tomorrow = r.plan.dayPlans[1];
  r = transition(id, 1, "delay", 20);
  assert.deepEqual(r.plan.dayPlans[1], tomorrow);
  r = transition(id, 2, "finish", 180);
  const first = r.plan.dayPlans[0].items[0];
  r = transition(id, 3, "pause", 0);
  assert.throws(() => transition(id, 4, "finish", 60));
  assert.equal(load(id).history.state, "paused");
  r = transition(id, 4, "continue", 0);
  assert.throws(() => transition(id, 4, "continue", 0));
  while (r.history.done < r.plan.dayPlans[0].items.length) r = transition(id, r.version, "finish", 60);
  assert.deepEqual(r.plan.dayPlans[0].items[0], first);
  assert.equal(r.history.done, r.plan.dayPlans[0].items.length);
  assert.throws(() => commit(id, r.version, r.plan, 0));
});
test("实际用时学习、跨行程采用和反例停用", async () => {
  const { transition } = await import("../src/agent/store.ts");
  const { toggle } = await import("../src/agent/horizon.ts");
  getDb().exec("DELETE FROM trip_events; DELETE FROM duration_policy");
  async function trip(city, minutes) {
    const { id } = await generateItinerary({ city, days: 4 });
    transition(id, 0, "start", 0);
    transition(id, 1, "finish", minutes);
    reflect();
    return load(id);
  }
  const a = await trip("西安", 200);
  assert.equal(a.history.lessons.length, 0);
  const b = await trip("上海", 205);
  const rule = b.history.lessons[0];
  assert.equal(rule.extra, 20);
  assert.equal(rule.before, 25);
  assert.equal(rule.after, 5);
  toggle(rule.kind, rule.revision, true);
  const c = await generateItinerary({ city: "北京", days: 4 });
  assert.equal(c.itinerary.dayPlans[0].items[0].duration, "200分钟");
  transition(c.id, 0, "start", 0);
  transition(c.id, 1, "finish", 180);
  reflect();
  assert.equal(load(c.id).history.lessons[0].enabled, 0);
});
