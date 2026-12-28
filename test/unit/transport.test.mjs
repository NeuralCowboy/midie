/**
 * 12306 集成的契约测试：站名码表、余票位置字段、席别过滤、白天/凌晨挑选、票价解析。
 * fixture 按 queryLeftTicket_end_js.js 的真实字段顺序构造。
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  parseStationName,
  resolveStation,
  parseTrainRows,
  pickDayNight,
  extractPrices,
} from "../../src/lib/transport.ts";

/** 按 12306 位置字段构造一行（36 列） */
function makeRow(over = {}) {
  const f = new Array(36).fill("");
  Object.assign(
    f,
    {
      2: "trainKey1",
      3: "G1105",
      6: "BXP",
      7: "WHN",
      8: "06:53",
      9: "08:29",
      10: "01:36",
      11: "Y",
      16: "06",
      17: "04",
      35: "O0",
    },
    over
  );
  return f.join("|");
}

const CODES = new Map([
  ["BXP", "北京西"],
  ["WHN", "武汉"],
]);

test("parseStationName：@ 分段、| 分列，坏段跳过", () => {
  const { name2code, code2name } = parseStationName(
    "@3|北京|BXP|bei|bj|1|0|@9|武汉|WHN|wuhan|wh|1|0|@@|坏段|@12|大连北|DPT|dajb|djn|1|0"
  );
  assert.equal(name2code.get("北京"), "BXP");
  assert.equal(code2name.get("WHN"), "武汉");
  assert.equal(name2code.get("大连北"), "DPT");
  assert.equal(name2code.get(""), undefined); // 坏段不入表
  assert.equal(name2code.size, 3);
});

test("resolveStation：市/站后缀都能解析", () => {
  const { name2code } = parseStationName("@3|北京|BXP|bei|bj|1|0|@9|武汉|WHN|wuhan|wh|1|0");
  assert.equal(resolveStation("武汉", name2code), "WHN");
  assert.equal(resolveStation("武汉市", name2code), "WHN");
  assert.equal(resolveStation("北京站", name2code), "BXP");
  assert.equal(resolveStation("Atlantis", name2code), "");
});

test("parseTrainRows：位置字段映射（车次/站码/时刻/可购/站序/席别码）", () => {
  const rows = parseTrainRows([makeRow()], CODES, "北京", "武汉");
  assert.equal(rows.length, 1);
  const t = rows[0];
  assert.equal(t.trainNo, "G1105");
  assert.equal(t.from, "北京西");
  assert.equal(t.to, "武汉");
  assert.equal(t.dep, "06:53");
  assert.equal(t.arr, "08:29");
  assert.equal(t.dur, "01:36");
  assert.equal(t.buy, true);
  assert.equal(t.trainKey, "trainKey1");
  assert.equal(t.fromNo, "06");
  assert.equal(t.toNo, "04");
  assert.equal(t.seatTypes, "O0");
});

test("parseTrainRows：候补（canWebBuy≠Y）与站码兜底", () => {
  const rows = parseTrainRows([makeRow({ 11: "N", 6: "XXX", 7: "YYY" })], CODES, "北京", "武汉");
  assert.equal(rows[0].buy, false);
  assert.equal(rows[0].from, "北京"); // 码表查不到 → 回退城市名
  assert.equal(rows[0].to, "武汉");
});

test("parseTrainRows：席别过滤（无/--/*/空 剔除，数字与有保留）", () => {
  const rows = parseTrainRows(
    [makeRow({ 30: "有", 29: "--", 28: "", 26: "*", 23: "3", 32: "无" })],
    CODES,
    "北京",
    "武汉"
  );
  const seats = rows[0].seats;
  const byLabel = Object.fromEntries(seats.map((s) => [s.label, s.val]));
  assert.equal(byLabel["二等"], "有");
  assert.equal(byLabel["软卧"], "3");
  assert.equal(byLabel["硬座"], undefined); // --
  assert.equal(byLabel["硬卧"], undefined); // 空
  assert.equal(byLabel["无座"], undefined); // *
  assert.equal(byLabel["商务"], undefined); // 无
});

test("parseTrainRows：短行与空车次跳过、上限 40", () => {
  const short = new Array(30).fill("x").join("|");
  const noNo = makeRow({ 3: "" });
  const many = Array.from({ length: 45 }, (_, i) => makeRow({ 3: "G" + i }));
  const rows = parseTrainRows([short, noNo, ...many], CODES, "北京", "武汉");
  assert.equal(rows.length, 40);
});

test("pickDayNight：白天留 10 + 凌晨留 4，按发车时间排序", () => {
  const rows = [];
  for (let i = 0; i < 12; i++)
    rows.push({
      trainNo: "D" + i,
      dep: `0${5 + Math.floor(i / 6)}:${String(10 + i).padStart(2, "0")}`,
      arr: "",
      dur: "",
      buy: true,
      seats: [],
    });
  for (let i = 0; i < 6; i++)
    rows.push({ trainNo: "N" + i, dep: `0${2 + (i % 3)}:3${i}`, arr: "", dur: "", buy: true, seats: [] });
  const picked = pickDayNight(rows);
  assert.equal(picked.length, 14);
  assert.equal(picked.filter((t) => t.dep < "05:00").length, 4);
  for (let i = 1; i < picked.length; i++) assert.ok(picked[i - 1].dep <= picked[i].dep, "应按发车时间排序");
});

test("extractPrices：A 前缀席别码 + OT 中文标签，去重、按价排序", () => {
  const prices = extractPrices({
    AO: "¥159.0",
    AM: "¥254.0",
    A4: "¥609.0",
    9: "¥1899.0",
    train_no: "ignore",
    start_station_no: "06",
    OT: ["优选一等座: ¥372.0", "一等：¥254.0", "坏行没有价格"],
  });
  // 排序：159 < 254 < 372 < 609 < 1899；OT 里的「一等」与键 AM 重复，只留一份
  assert.deepEqual(
    prices.map((p) => p.label),
    ["二等", "一等", "优选一等座", "软卧", "商务"]
  );
  assert.deepEqual(
    prices.map((p) => p.price),
    ["159.0", "254.0", "372.0", "609.0", "1899.0"]
  );
});

test("extractPrices：坏数据静默跳过", () => {
  assert.deepEqual(extractPrices({}), []);
  assert.deepEqual(extractPrices({ AO: "159" }), []); // 无 ¥ 前缀
  assert.deepEqual(extractPrices({ AZ: "¥99.0" }), []); // 未知席别码 → 空标签，跳过
  assert.deepEqual(extractPrices({ OT: "不是数组" }), []);
});
