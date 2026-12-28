import { test } from "node:test";
import assert from "node:assert/strict";
import {
  composeKbAnswer,
  composeMuseumSummary,
  composePlanSummary,
  detectCities,
  hasPhotoIntent,
  hasPlanIntent,
  hasTransportIntent,
  isSelfQuestion,
  matchMuseumSlug,
  parseTransport,
  parseTripDays,
} from "../../src/lib/demo-brain.ts";

test("detectCities: 按出现位置排序，支持方向判定", () => {
  assert.deepEqual(detectCities("从武汉去长沙玩"), ["武汉", "长沙"]);
  assert.deepEqual(detectCities("先回长沙，再回武汉"), ["长沙", "武汉"]);
  assert.deepEqual(detectCities("随便逛逛"), []);
});

test("parseTripDays: 阿拉伯与中文数字，超范围返回 null", () => {
  assert.equal(parseTripDays("西安3天"), 3);
  assert.equal(parseTripDays("两日行程"), 2);
  assert.equal(parseTripDays("三天两晚"), 3);
  assert.equal(parseTripDays("玩9天"), null);
  assert.equal(parseTripDays("西安"), null);
});

test("matchMuseumSlug: 六馆别名命中，未知馆返回 null", () => {
  assert.equal(matchMuseumSlug("我想去故宫"), "gugong");
  assert.equal(matchMuseumSlug("紫禁城有什么"), "gugong");
  assert.equal(matchMuseumSlug("国家博物馆"), "guobo");
  assert.equal(matchMuseumSlug("湖南博物院"), "xiangbo");
  assert.equal(matchMuseumSlug("湖北博物院"), null);
  assert.equal(matchMuseumSlug("随便"), null);
});

test("parseTransport: 两城 + 交通方式 + 日期", () => {
  const now = new Date(2026, 11, 28);
  const tp = parseTransport("武汉到长沙明天的高铁", now);
  assert.ok(tp);
  assert.equal(tp.from, "武汉");
  assert.equal(tp.to, "长沙");
  assert.equal(tp.mode, "train");
  assert.equal(tp.date, "2026-12-29");
  const tp2 = parseTransport("北京到广州飞机", now);
  assert.equal(tp2.mode, "plane");
  assert.equal(tp2.date, undefined);
  assert.equal(parseTransport("武汉怎么去", now), null);
});

test("意图识别", () => {
  assert.ok(hasTransportIntent("武汉到长沙的高铁"));
  assert.ok(!hasTransportIntent("西安有什么好玩的"));
  assert.ok(hasPhotoIntent("有黄鹤楼的照片吗"));
  assert.ok(hasPhotoIntent("长什么样"));
  assert.ok(hasPlanIntent("西安三天行程"));
  assert.ok(hasPlanIntent("帮我规划一下"));
  assert.ok(isSelfQuestion("你是谁"));
  assert.ok(!isSelfQuestion("苏州好玩吗"));
});

test("composeKbAnswer: 编排博物馆块为要点，空结果返回空串", () => {
  assert.equal(composeKbAnswer("（知识库暂无相关内容）"), "");
  const kb =
    "【博物馆：湖南博物院（长沙）】\n简介文字\n看点：马王堆汉墓、T形帛画、素纱单衣\n" +
    "· 马王堆汉墓（汉）：故事一\n· 素纱单衣（汉）：故事二\n路线：主馆(2h)\n提示：周一闭馆；提前预约";
  const out = composeKbAnswer(kb);
  assert.ok(out.includes("湖南博物院（长沙）"));
  assert.ok(out.includes("看点：马王堆汉墓、T形帛画、素纱单衣"));
  assert.ok(out.includes("不容错过：马王堆汉墓、素纱单衣"));
  assert.ok(out.includes("贴士：周一闭馆"));
});

test("composeMuseumSummary: 命中馆名给真实看点，未命中给通用兜底", () => {
  const ok = composeMuseumSummary("已渲染 湖南博物院 卡片。请补充一句最有温度的看点。");
  assert.ok(ok.includes("湖南博物院"));
  assert.ok(ok.includes("看点："));
  assert.ok(ok.includes("不容错过："));
  assert.ok(composeMuseumSummary("已渲染 未知馆 卡片。").includes("深度卡片"));
});

test("composePlanSummary: 逐日编排真实行程", () => {
  const it = {
    title: "西安两日慢游",
    city: "西安",
    days: 2,
    summary: "",
    dayPlans: [
      { day: 1, theme: "历史课", items: [{ title: "兵马俑" }, { title: "陕历博" }] },
      { day: 2, theme: "城墙根", items: [{ title: "古城墙" }] },
    ],
  };
  const out = composePlanSummary(it);
  assert.ok(out.includes("西安两日慢游"));
  assert.ok(out.includes("Day 1（历史课）：兵马俑、陕历博"));
  assert.ok(out.includes("Day 2（城墙根）：古城墙"));
});
