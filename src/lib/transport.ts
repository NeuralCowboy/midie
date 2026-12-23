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

/** 票价缓存（车次+日期+区段 → 价格），10 分钟内复用，避免重复打 12306 */
const priceCache = new Map<string, { at: number; prices: { label: string; price: string }[] }>();
const PRICE_TTL = 10 * 60_000;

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
      trainKey: f[2],
      fromNo: f[16],
      toNo: f[17],
      seatTypes: f[35] || "",
    });
    if (out.length >= 40) break;
  }
  // 接口按发车时间排序，凌晨车排前面；全取会淹没白天高铁 → 白天留 10 趟 + 凌晨留 4 趟，再按时间排序
  const byDep = (a: TrainRow, b: TrainRow) => a.dep.localeCompare(b.dep);
  const day = out.filter((t) => t.dep >= "05:00").sort(byDep);
  const night = out.filter((t) => t.dep < "05:00").sort(byDep);
  const picked = [...day.slice(0, 10), ...night.slice(0, 4)].sort(byDep);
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
            headers: { "User-Agent": UA, Cookie: cookie, Referer: "https://kyfw.12306.cn/otn/leftTicket/init" },
            signal: AbortSignal.timeout(8_000),
          }
        );
        if (!r.ok) return t;
        const j2 = (await r.json()) as { data?: Record<string, unknown> };
        const data = j2.data || {};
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