/** 图谱实体发现：城市前缀实体、后缀实体、碎句/别名/元词过滤 */
import test from "node:test";
import assert from "node:assert/strict";
import { discover, inferType } from "../../src/lib/atlas-store.ts";

test("城市前缀实体：剥「的/之」，剥完太短保留全名", () => {
  const a = discover("成都的杜甫草堂有什么好玩的");
  assert.ok(
    a.some((e) => e.name === "杜甫草堂" && e.city === "chengdu"),
    "杜甫草堂应带城市"
  );
  const b = discover("我想去沈阳故宫");
  assert.ok(
    b.some((e) => e.name === "沈阳故宫" && e.city === "shenyang"),
    "沈阳故宫不应被剥成「故宫」"
  );
  const c = discover("武汉大学很美");
  assert.ok(
    c.some((e) => e.name === "武汉大学"),
    "武汉大学不能剥成「大学」"
  );
});

test("无城市后缀实体：博物馆/祠庙", () => {
  const a = discover("参观湖南省博物馆");
  assert.ok(a.some((e) => e.name === "湖南省博物馆"));
  const b = discover("去孔子庙祭拜");
  assert.ok(b.some((e) => e.name === "孔子庙"));
  for (const list of [a, b]) for (const e of list) assert.ok(e.name.length >= 3, "不应产出碎句");
});

test("城市前缀覆盖更多后缀：泉", () => {
  const c = discover("杭州的虎跑泉");
  assert.ok(c.some((e) => e.name === "虎跑泉" && e.city === "hangzhou"));
});

test("过滤：碎句、虚词、连接词、元词、已知别名、纯城市名", () => {
  assert.deepEqual(discover("我想去武汉玩"), []); // 无实体后缀
  assert.deepEqual(discover("参观故宫博物院"), []); // ALIAS 已知
  assert.deepEqual(discover("北京有什么推荐"), []); // 纯城市名 + 元词
  for (const e of discover("比如大唐芙蓉园以及大唐不夜城还有大明湖")) {
    assert.ok(!/^(比如|以及|还有)/.test(e.name));
  }
});

test("上限 6 个实体", () => {
  const text = "苏州的拙政园、狮子林、虎丘、寒山寺、留园、网师园、耦园、艺圃";
  assert.ok(discover(text).length <= 6);
});

test("inferType：博物馆/文物/去处", () => {
  assert.equal(inferType("湖南博物院"), "museum");
  assert.equal(inferType("国家博物馆"), "museum");
  assert.equal(inferType("后母戊鼎"), "relic");
  assert.equal(inferType("四羊方尊"), "relic");
  assert.equal(inferType("黄鹤楼"), "spot");
  assert.equal(inferType("大明湖"), "spot");
});
