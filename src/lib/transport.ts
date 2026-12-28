/**
 * 实时交通查询：火车走 12306 官网接口（站名码表 + 余票查询，无需登录）；
 * 飞机/汽车无公开实时接口，退化为网页检索摘要。失败静默返回空。
 * 限速保护：请求前随机抖动；连续失败触发 60s 冷却，防封 IP。
 */
import { logEvent } from "./log";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

export interface TrainRow {
  trainNo: string;
  from: string;
  to: string;
  dep: string;
  arr: string;
  dur: string;
  buy: boolean; // 是否可直接购票（否则候补）
  seats: { label: string; val: string }[];
  prices?: { label: string; price: string }[]; // 各席别票价（元）
  /** 价格接口所需的内部字段 */
  trainKey?: string;
  fromNo?: string;
  toNo?: string;
  seatTypes?: string;
}

/** 12306 价格接口的席别码 → 中文名；响应键带 A 前缀（A3=硬卧），查表前剥掉 */
const PRICE_LABEL: Record<string, string> = {
  "9": "商务",
  P: "特等",
  M: "一等",
  O: "二等",
  D: "优选一等",
  MIN: "优选一等",
  "6": "高软",
  A: "高动",
  I: "一等卧",
  J: "二等卧",
  "4": "软卧",
  "3": "硬卧",
  "2": "软座",
  "1": "硬座",
  WZ: "无座",
};

/** 12306 官方前端 JS 的座位位置映射（queryLeftTicket_end_js.js） */
const SEAT_FIELDS: [number, string][] = [
  [32, "商务"],
  [25, "特等"],
  [31, "一等"],
  [30, "二等"],
  [20, "优选一等"],
  [21, "高软"],
  [23, "软卧"],
  [24, "软座"],
  [28, "硬卧"],
  [29, "硬座"],
  [26, "无座"],
];

let stationCache: { name2code: Map<string, string>; code2name: Map<string, string> } | null = null;

/** 限速保护状态：连续失败计数 + 冷却截止时间 */
let consecutiveFails = 0;
let cooldownUntil = 0;
function noteResult(ok: boolean): void {
  if (ok) {
    consecutiveFails = 0;
    return;
  }
  if (++consecutiveFails >= 3) {
    cooldownUntil = Date.now() + 60_000;
    consecutiveFails = 0;
    logEvent("transport_cooldown", { ms: 60_000 }, "warn");
  }
}

/** 票价缓存（车次+日期+区段 → 价格），10 分钟内复用，避免重复打 12306 */
const priceCache = new Map<string, { at: number; prices: { label: string; price: string }[] }>();
const PRICE_TTL = 10 * 60_000;

/** 解析 12306 站名码表（@ 分隔站点段，| 分隔字段：序号|中文名|码|拼音|缩写） */
export function parseStationName(txt: string): {
  name2code: Map<string, string>;
  code2name: Map<string, string>;
} {
  const name2code = new Map<string, string>();
  const code2name = new Map<string, string>();
  for (const seg of txt.split("@")) {
    const f = seg.split("|");
    if (f.length > 2 && f[1] && f[2]) {
      name2code.set(f[1], f[2]);
      code2name.set(f[2], f[1]);
    }
  }
  return { name2code, code2name };
}

async function loadStations() {
  if (stationCache) return stationCache;
  const r = await fetch("https://kyfw.12306.cn/otn/resources/js/framework/station_name.js", {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error("station_name " + r.status);
  stationCache = parseStationName(await r.text());
  return stationCache;
}

/** 城市名 → 12306 车站码（支持「武汉」「武汉站」「武汉市」） */
export function resolveStation(city: string, name2code: Map<string, string>): string {
  const clean = city.replace(/(市|站)$/, "");
  return name2code.get(city) || name2code.get(clean) || name2code.get(city + "站") || "";
}

/**
 * 解析 leftTicket/query 的 result 行（位置字段契约，来自 queryLeftTicket_end_js.js）：
 * 2=trainKey 3=车次 6=出发站码 7=到达站码 8/9/10=发/到/历时 11=可购 16/17=站序 35=席别码
 */
export function parseTrainRows(
  result: string[],
  code2name: Map<string, string>,
  fromCity: string,
  toCity: string
): TrainRow[] {
  const out: TrainRow[] = [];
  for (const row of result) {
    const f = row.split("|");
    if (f.length < 33 || !f[3]) continue;
    const seats: TrainRow["seats"] = [];
    for (const [i, label] of SEAT_FIELDS) {
      const v = (f[i] || "").trim();
      if (v && v !== "无" && v !== "--" && v !== "*") seats.push({ label, val: v });
    }
    out.push({
      trainNo: f[3],
      from: code2name.get(f[6]) || fromCity,
      to: code2name.get(f[7]) || toCity,
      dep: f[8],
      arr: f[9],
      dur: f[10],
      buy: f[11] === "Y",
      seats,
      trainKey: f[2],
      fromNo: f[16],
      toNo: f[17],
      seatTypes: f[35] || "",
    });
    if (out.length >= 40) break;
  }
  return out;
}

/** 接口按发车时间排序，凌晨车排前面；全取会淹没白天高铁 → 白天留 10 趟 + 凌晨留 4 趟，再按时间排序 */
export function pickDayNight(rows: TrainRow[]): TrainRow[] {
  const byDep = (a: TrainRow, b: TrainRow) => a.dep.localeCompare(b.dep);
  const day = rows.filter((t) => t.dep >= "05:00").sort(byDep);
  const night = rows.filter((t) => t.dep < "05:00").sort(byDep);
  return [...day.slice(0, 10), ...night.slice(0, 4)].sort(byDep);
}

/** 解析 queryTicketPrice 响应：A 前缀席别码键 + OT 中文标签数组 → 去重、按价排序的票价表 */
export function extractPrices(data: Record<string, unknown>): { label: string; price: string }[] {
  const prices: { label: string; price: string }[] = [];
  const seen = new Set<string>();
  const add = (label: string, price: string) => {
    if (label && price && !seen.has(label)) {
      seen.add(label);
      prices.push({ label, price });
    }
  };
  for (const [k, v] of Object.entries(data)) {
    if (k === "OT" || k === "train_no") continue;
    if (typeof v === "string" && v.startsWith("¥")) add(PRICE_LABEL[k.replace(/^A/, "")] || "", v.slice(1));
  }
  // OT 数组带完整中文标签（如「优选一等座: ¥372.0」）
  if (Array.isArray(data.OT))
    for (const s of data.OT) {
      const m = /^(.+?)[:：]\s*¥([\d.]+)$/.exec(String(s));
      if (m) add(m[1].trim(), m[2]);
    }
  prices.sort((a, b) => Number(a.price) - Number(b.price));
  return prices;
}

/** 查某日两城之间的车次（12306 实时余票） */
export async function queryTrains(fromCity: string, toCity: string, date: string): Promise<TrainRow[]> {
  // 冷却期：上游连续失败后暂停请求 60s，直接给空结果
  if (Date.now() < cooldownUntil) {
    logEvent("transport_query", { from: fromCity, to: toCity, skipped: "cooldown" }, "warn");
    return [];
  }
  // 随机抖动，错开请求节奏
  await new Promise((r) => setTimeout(r, Math.random() * 200));
  const { name2code, code2name } = await loadStations();
  const from = resolveStation(fromCity, name2code);
  const to = resolveStation(toCity, name2code);
  if (!from || !to) return [];
  // 先访问 init 页拿 JSESSIONID cookie，否则 query 被拒
  const home = await fetch("https://kyfw.12306.cn/otn/leftTicket/init", {
    headers: { "User-Agent": UA },
    redirect: "manual",
    signal: AbortSignal.timeout(10_000),
  });
  const cookie = (home.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
  const url =
    `https://kyfw.12306.cn/otn/leftTicket/query?leftTicketDTO.train_date=${date}` +
    `&leftTicketDTO.from_station=${from}&leftTicketDTO.to_station=${to}&purpose_codes=ADULT`;
  const t0 = Date.now();
  let r: Response;
  try {
    r = await fetch(url, {
      headers: { "User-Agent": UA, Cookie: cookie, Referer: "https://kyfw.12306.cn/otn/leftTicket/init" },
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    noteResult(false);
    logEvent(
      "transport_query",
      { from: fromCity, to: toCity, ms: Date.now() - t0, err: e instanceof Error ? e.message : "fetch 失败" },
      "warn"
    );
    return [];
  }
  if (!r.ok) {
    noteResult(false);
    logEvent(
      "transport_query",
      { from: fromCity, to: toCity, ms: Date.now() - t0, err: "HTTP " + r.status },
      "warn"
    );
    return [];
  }
  const j = (await r.json().catch(() => null)) as { data?: { result?: string[] } } | null;
  const rows = parseTrainRows(j?.data?.result || [], code2name, fromCity, toCity);
  noteResult(rows.length > 0 || Boolean(j));
  logEvent("transport_query", { from: fromCity, to: toCity, ms: Date.now() - t0, trains: rows.length });
  const picked = pickDayNight(rows);
  // 票价：queryTicketPrice 官方接口，并发查、单趟限时，失败静默跳过
  const priced = await Promise.all(
    picked.map(async (t) => {
      if (!t.trainKey || !t.seatTypes) return t;
      const ck = `${t.trainKey}|${date}|${t.fromNo}|${t.toNo}`;
      const cached = priceCache.get(ck);
      if (cached && Date.now() - cached.at < PRICE_TTL) {
        return cached.prices.length ? { ...t, prices: cached.prices } : t;
      }
      try {
        const r = await fetch(
          `https://kyfw.12306.cn/otn/leftTicket/queryTicketPrice?train_no=${t.trainKey}` +
            `&from_station_no=${t.fromNo}&to_station_no=${t.toNo}&seat_types=${t.seatTypes}&train_date=${date}`,
          {
            headers: {
              "User-Agent": UA,
              Cookie: cookie,
              Referer: "https://kyfw.12306.cn/otn/leftTicket/init",
            },
            signal: AbortSignal.timeout(8_000),
          }
        );
        // 车次票价失败可见化（原来完全静默）
        if (!r.ok) {
          logEvent("transport_price", { train: t.trainNo, err: "HTTP " + r.status }, "warn");
          return t;
        }
        const j2 = (await r.json()) as { data?: Record<string, unknown> };
        const prices = extractPrices(j2.data || {});
        // 2026-12 实测：12306 该接口对多数车次返回空 data（上游退化）。
        // 契约：拿不到价格就静默无价，卡片只展示余票；价格恢复后无需改代码。
        if (!prices.length) logEvent("transport_price", { train: t.trainNo, empty: true }, "warn");
        priceCache.set(ck, { at: Date.now(), prices });
        if (priceCache.size > 200) {
          const oldest = [...priceCache.entries()].sort((a, b) => a[1].at - b[1].at)[0][0];
          priceCache.delete(oldest);
        }
        return prices.length ? { ...t, prices } : t;
      } catch {
        return t;
      }
    })
  );
  return priced;
}
