/**
 * 实时交通查询：火车走 12306 官网接口（站名码表 + 余票查询，无需登录）；
 * 飞机/汽车无公开实时接口，退化为网页检索摘要。失败静默返回空。
 */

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
}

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

async function loadStations() {
  if (stationCache) return stationCache;
  const r = await fetch("https://kyfw.12306.cn/otn/resources/js/framework/station_name.js", {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error("station_name " + r.status);
  const txt = await r.text();
  const name2code = new Map<string, string>();
  const code2name = new Map<string, string>();
  for (const seg of txt.split("@")) {
    const f = seg.split("|");
    if (f.length > 2 && f[1] && f[2]) {
      name2code.set(f[1], f[2]);
      code2name.set(f[2], f[1]);
    }
  }
  stationCache = { name2code, code2name };
  return stationCache;
}

/** 城市名 → 12306 车站码（支持「武汉」「武汉站」「武汉市」） */
export function resolveStation(city: string, name2code: Map<string, string>): string {
  const clean = city.replace(/(市|站)$/, "");
  return name2code.get(city) || name2code.get(clean) || name2code.get(city + "站") || "";
}

/** 查某日两城之间的车次（12306 实时余票） */
export async function queryTrains(fromCity: string, toCity: string, date: string): Promise<TrainRow[]> {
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
  const r = await fetch(url, {
    headers: { "User-Agent": UA, Cookie: cookie, Referer: "https://kyfw.12306.cn/otn/leftTicket/init" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) return [];
  const j = (await r.json()) as { data?: { result?: string[] } };
  const out: TrainRow[] = [];
  for (const row of j.data?.result || []) {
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
    });
    if (out.length >= 12) break;
  }
  return out;
}