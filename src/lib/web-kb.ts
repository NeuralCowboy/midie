/**
 * 联网知识补全：用户问到知识库未覆盖的城市时，
 * 检索网上资料 → 写入记忆笔记 → 喂给图谱 Workflow 生成新节点 → 返回摘要供回答引用。
 */
import { getDb } from "./db";
import { ATLAS_NODES } from "./atlas-data";
import { GAZETTEER } from "./atlas-map";
import { searchWeb } from "./web";
import { addNote } from "./memory";
import { runAtlasWorkflow } from "./atlas-store";

/** 该城市已有多少博物馆/景点/文物节点（静态图谱 + 动态 DB，两者都要算——只算 DB 会把已覆盖城市误判为未覆盖） */
function coverage(cityId: string): number {
  const gaz = GAZETTEER.find((g) => g.id === cityId);
  const staticN = gaz ? ATLAS_NODES.filter((n) => n.city === gaz.name).length : 0;
  const r = getDb()
    .prepare(
      "SELECT COUNT(*) AS c FROM atlas_nodes WHERE (city=? OR city=?) AND type IN ('museum','spot','relic')"
    )
    .get(cityId, "city-" + cityId) as { c: number };
  return staticN + r.c;
}

/** 从检索文本中提炼实体名（博物馆/名胜后缀 + 虚词过滤） */
const ENT =
  /[\u4e00-\u9fa5]{2,10}?(?:博物馆|博物院|纪念馆|美术馆|故宫|古镇|古城|楼|阁|塔|寺|祠|洞|大桥|江滩|巷|大街|老街|遗址|陵|窟|公园|湖)/g;
const STOP = /[的和与及或是在了吗呢吧啊我你他她它您们都不很就也还这那有去想要看推荐可以]/;

function extractEntities(text: string): string[] {
  const out: string[] = [];
  let m: RegExpExecArray | null;
  ENT.lastIndex = 0;
  while ((m = ENT.exec(text)) && out.length < 8) {
    const name = m[0];
    if (STOP.test(name) || name.length < 3) continue;
    if (/^(比如|前往|直达|号线|聊|目前|如果)/.test(name) || /(任何|行程|攻略|路线|规划|覆盖)/.test(name))
      continue;
    if (GAZETTEER.some((g) => name === g.name || name.includes(g.name))) continue;
    if (!out.includes(name)) out.push(name);
  }
  return out;
}

/** 该城市图谱覆盖是否已足够（>=3 个博物馆/景点/文物节点）：足够则无需联网补全 */
export function isCityCovered(cityId: string): boolean {
  return coverage(cityId) >= 3;
}

/**
 * 为未覆盖城市联网补全知识。返回检索摘要行（已覆盖或检索失败返回 null）。
 * 结果：记忆笔记（可被 search_knowledge 检索到）+ 图谱新节点。
 */
export async function enrichCityFromWeb(cityId: string): Promise<string[] | null> {
  const gaz = GAZETTEER.find((g) => g.id === cityId);
  if (!gaz) return null;
  if (coverage(cityId) >= 3) return null; // 已覆盖，不重复检索

  const [museums, spots] = await Promise.all([
    searchWeb(`${gaz.name} 博物馆 推荐`, 5),
    searchWeb(`${gaz.name} 必去景点 推荐`, 5),
  ]);
  const results = [...museums, ...spots].slice(0, 8);
  if (!results.length) return null;

  // 1) 写入记忆笔记（长期知识，search_knowledge / 做梦都能用到）
  const text = results
    .map((r) => `· ${r.title}${r.snippet ? "——" + r.snippet : ""}`)
    .join("\n")
    .slice(0, 2500);
  try {
    addNote("note", `联网检索 · ${gaz.name}文旅资料`, text, "web", gaz.name);
  } catch {
    /* 记忆写入失败不影响主流程 */
  }

  // 2) 喂图谱 Workflow（后台异步，不阻塞回答）：hints 直接给出检索提炼的实体 + LLM 富化
  const corpus = results.map((r) => `${r.title} ${r.snippet}`).join(" ");
  const hints = extractEntities(corpus).map((name) => ({ name, city: gaz.id }));
  void runAtlasWorkflow(`${gaz.name}\n${corpus.slice(0, 1500)}`, hints).catch(() => {
    /* 图谱生长失败不影响回答 */
  });

  return results.map((r) => `${r.title}${r.snippet ? "：" + r.snippet : ""}`);
}

/** 富化缓存（城市 → 摘要，30 分钟）：短期内重复提问不再打检索源 */
const enrichCache = new Map<string, { at: number; snippets: string[] }>();
const ENRICH_TTL = 30 * 60_000;

export async function enrichCityCached(cityId: string): Promise<string[] | null> {
  const hit = enrichCache.get(cityId);
  if (hit && Date.now() - hit.at < ENRICH_TTL) return hit.snippets;
  const snippets = await enrichCityFromWeb(cityId);
  if (snippets?.length) {
    enrichCache.set(cityId, { at: Date.now(), snippets });
    if (enrichCache.size > 64) {
      const oldest = [...enrichCache.entries()].sort((a, b) => a[1].at - b[1].at)[0][0];
      enrichCache.delete(oldest);
    }
  }
  // 失败/无结果不缓存，允许下次重试
  return snippets;
}
