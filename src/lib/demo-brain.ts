/**
 * 演示模式的「大脑」：全部为纯函数，行为可用单测锁死。
 * 原则：命中就精确响应；不命中就追问，绝不静默给错答案
 * （旧版硬编码 5 城/6 馆，问成都给北京行程、问湖北博物院给上博卡片——已废除）。
 */
import { GAZETTEER } from "./atlas-map";
import { fmtDate } from "./date-guard";
import { MUSEUMS } from "./museum-data";
import type { Itinerary } from "./planner";

/** museum_profile 工具返回 → 总结（用真实馆藏数据编排看点/镇馆文物） */
export function composeMuseumSummary(toolContent: string): string {
  const nm = toolContent.match(/已渲染 (.+?) 卡片/);
  const m = nm ? MUSEUMS.find((x) => x.name === nm[1]) : undefined;
  if (m)
    return (
      `${m.name}的卡片在上面 ✨\n` +
      `· 看点：${m.highlights.slice(0, 3).join("、")}\n` +
      `· 不容错过：${m.relics
        .slice(0, 2)
        .map((r) => r.name)
        .join("、")}\n` +
      `想把它排进行程的话，告诉我城市和天数就好。`
    );
  return "上面是这座博物馆的深度卡片 ✨ 文物故事、推荐路线和实用提示都在里面。想把它排进行程，告诉我城市和天数就好。";
}

/** generate_itinerary 工具返回 → 总结（用真实行程数据逐日编排） */
export function composePlanSummary(it: Itinerary): string {
  if (it.dayPlans.length && it.dayPlans.every(
    d => d.items.length === 1 && d.items[0].title === it.city + "自由漫游"
  )) return it.summary;
  const lines = it.dayPlans.map(
    (d) =>
      `· Day ${d.day}（${d.theme}）：${d.items
        .map((i) => i.title)
        .join("、")}`
  );
  return (
    `${it.title}排好啦 🦋\n${lines.join("\n")}\n` +
    `点卡片看每天的时间轴与贴士；想调节奏、换风格，直接说一声。`
  );
}

/** 城市名按「出现位置」排序（不是 gazetteer 顺序），支持「武汉到长沙」方向判定 */
export function detectCities(text: string): string[] {
  const found: { name: string; idx: number }[] = [];
  for (const g of GAZETTEER) {
    const idx = text.indexOf(g.name);
    if (idx >= 0) found.push({ name: g.name, idx });
  }
  found.sort((a, b) => a.idx - b.idx);
  return found.map((f) => f.name);
}

const CN_NUM: Record<string, number> = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7 };

/** 「3 天」「三天」「两日」→ 数字；解析不到或超范围返回 null */
export function parseTripDays(text: string): number | null {
  const m = text.match(/([1-7一二三四五六七八两])\s*[天日]/);
  if (!m) return null;
  const n = CN_NUM[m[1]] ?? Number(m[1]);
  return n >= 1 && n <= 7 ? n : null;
}

/** 六馆别名 → slug；不命中返回 null（绝不默认给错馆） */
const MUSEUM_ALIASES: [RegExp, string][] = [
  [/故宫|紫禁城|gugong/i, "gugong"],
  [/国博|国家博物馆|guobo/i, "guobo"],
  [/陕历博|陕西历史博物馆|sem|shanli/i, "shanli"],
  [/苏博|苏州博物馆|subo/i, "subo"],
  [/湘博|湖南博物|xiangbo/i, "xiangbo"],
  [/上博|上海博物馆|shangbo/i, "shangbo"],
];
export function matchMuseumSlug(text: string): string | null {
  for (const [re, slug] of MUSEUM_ALIASES) if (re.test(text)) return slug;
  return null;
}

export interface TransportArgs {
  from: string;
  to: string;
  mode: "train" | "plane" | "bus";
  /** YYYY-MM-DD；未提日期为 undefined（下游默认明天） */
  date?: string;
}

/** 「武汉到长沙明天的高铁」→ { from, to, mode, date }；城市不足两个返回 null */
export function parseTransport(text: string, now = new Date()): TransportArgs | null {
  const cities = detectCities(text);
  if (cities.length < 2) return null;
  const mode: TransportArgs["mode"] = /飞机|航班|机票|直飞/.test(text)
    ? "plane"
    : /汽车|客运|大巴|长途/.test(text)
      ? "bus"
      : "train";
  let date: string | undefined;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (/明天/.test(text)) date = fmtDate(new Date(today.getTime() + 86_400_000));
  else if (/后天/.test(text)) date = fmtDate(new Date(today.getTime() + 2 * 86_400_000));
  else {
    const md = text.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/);
    if (md) {
      const d = new Date(now.getFullYear(), Number(md[1]) - 1, Number(md[2]));
      if (d >= today) date = fmtDate(d);
    }
  }
  return { from: cities[0], to: cities[1], mode, date };
}

export function hasPhotoIntent(text: string): boolean {
  return /照片|图片|实拍|有图|图呢|配图|长什么样|什么样子/.test(text);
}

export function hasTransportIntent(text: string): boolean {
  return /车次|高铁|火车|机票|航班|客运|汽车|怎么去|如何到|怎样到/.test(text);
}

export function hasPlanIntent(text: string): boolean {
  return /规划|行程|旅行|旅游|玩|几天|plan|trip|itinerary/i.test(text) || parseTripDays(text) !== null;
}

/** 自我认知/机制类问题：直接答，不打知识库 */
export function isSelfQuestion(text: string): boolean {
  return /你是谁|你叫什么|能做什么|会什么|做什么的|介绍一下你/.test(text);
}

/**
 * 把 searchKnowledge 的【】结构化输出编排成纯文本要点。
 * 无相关内容返回空串（调用方自行兜底）。
 */
export function composeKbAnswer(kb: string): string {
  if (!kb || kb.includes("知识库暂无相关内容")) return "";
  const out: string[] = [];
  for (const block of kb.split("\n\n")) {
    if (block.startsWith("【博物馆：")) {
      const m = block.match(/^【博物馆：([^（]+)（([^）]+)）】\n([\s\S]*)$/);
      if (!m) continue;
      const [, name, city, body] = m;
      out.push(`${name}（${city}）`);
      const highlights = body.match(/^看点：(.+)$/m)?.[1];
      if (highlights) out.push("· 看点：" + highlights.split("、").slice(0, 3).join("、"));
      const relics = body
        .split("\n")
        .filter((l) => l.startsWith("· "))
        .slice(0, 2)
        .map((l) => l.slice(2).split("：")[0].split("（")[0]);
      if (relics.length) out.push("· 不容错过：" + relics.join("、"));
      const tip = body.match(/^提示：(.+)$/m)?.[1];
      if (tip) out.push("· 贴士：" + tip.split("；")[0]);
    } else if (block.startsWith("【记忆")) {
      out.push(
        "· " +
          block
            .replace(/^【记忆·[^】]*】/, "")
            .replace(/\s+/g, " ")
            .slice(0, 60)
      );
    }
  }
  return out.join("\n");
}
