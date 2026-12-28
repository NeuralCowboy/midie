import { getDb } from "./db";
import { chat, extractJson, isConfigured, type ChatMsg } from "./llm";
import {
  ATLAS_EDGES,
  ATLAS_NODES,
  type AtlasEdge,
  type AtlasNode,
  type NodeType,
  type RelType,
} from "./atlas-data";
import { GAZETTEER } from "./atlas-map";

/**
 * 动态图谱：用户搜索带出的新实体（如「沈阳故宫」）会自动入图，
 * 推断类型与城市，并与既有节点建立 所在/馆藏/主题/出处 关系。
 */

/** 静态节点的常见别名 → id，避免重复建点 */
const ALIAS: Record<string, string> = {
  故宫: "gugong",
  故宫博物院: "gugong",
  紫禁城: "gugong",
  国博: "guobo",
  国家博物馆: "guobo",
  中国国家博物馆: "guobo",
  陕历博: "shanli",
  陕西历史博物馆: "shanli",
  苏博: "subo",
  苏州博物馆: "subo",
  湘博: "xiangbo",
  湖南博物院: "xiangbo",
  上博: "shangbo",
  上海博物馆: "shangbo",
  兵马俑: "bingmayong",
  秦始皇兵马俑: "bingmayong",
  秦始皇帝陵: "bingmayong",
  外滩: "waitan",
  拙政园: "zhuozheng",
  大雁塔: "dayanta",
  城墙: "chengqiang",
  橘子洲: "juzizhou",
  岳麓山: "yuelu",
  豫园: "yuyuan",
  后母戊鼎: "houmuwu",
  四羊方尊: "siyang",
  素纱襌衣: "suyi",
  清明上河图: "qingming",
};

/** 主题关键词 → 静态主题节点 */
const THEME_KEYS: [RegExp, string][] = [
  [/青铜|方尊|鼎/, "shangzhou"],
  [/唐|长安|丝路|驼/, "tang"],
  [/汉墓|帛画|漆器|马王堆/, "han"],
  [/运河|漕运|水线/, "canal"],
  [/御|宫|皇家|宫廷/, "palace"],
  [/园林|江南|文人/, "jiangnan"],
  [/楚|屈原|骚/, "chu"],
  [/工业|厂房|纺织/, "industry"],
  [/胡同|市井|漫步|citywalk/i, "citywalk"],
];

function djb2(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return "dyn-" + (h >>> 0).toString(36);
}

function staticIds(): Set<string> {
  return new Set(ATLAS_NODES.map((n) => n.id));
}

export function inferType(name: string): NodeType {
  if (/博物院|博物馆|故宫|美术馆|纪念馆/.test(name)) return "museum";
  if (/鼎|尊|壶|杯|幢|帛画|襌衣|瓷碗|玛瑙|方升|宝幢/.test(name)) return "relic";
  return "spot";
}

/** 虚词黑名单：含这些字的候选是碎句不是实体 */
const STOP = /[的和与及或是在了吗呢吧啊我你他她它您们都不很就也还这那有去想要看推荐可以]/;

/** 从文本中发现候选实体：城市前缀实体 + 博物馆/文物后缀实体 */
export function discover(text: string): { name: string; city?: string }[] {
  const out: { name: string; city?: string }[] = [];
  const known = new Set([...ATLAS_NODES.map((n) => n.name), ...Object.keys(ALIAS)]);
  const add = (name: string, city?: string) => {
    // 剥掉句首的「我/想/去/看看」等虚词，避免把动词短语当成实体
    const clean = name.replace(/^[我们您他她它想要去达到看参观了解搜索查]+/, "");
    if (clean.length < 3 || clean.length > 14) return;
    if (STOP.test(clean)) return; // 含虚词 → 碎句，拒收
    if (/^(比如|前往|直达|号线|聊|目前|如果|以及|还有)/.test(clean)) return; // 连接词开头 → 碎句
    if (/(任何|行程|攻略|路线|规划|覆盖)/.test(clean)) return; // 元词汇 → 不是实体
    if (known.has(clean) || ALIAS[clean]) return;
    if (GAZETTEER.some((g) => g.name === clean)) return; // 纯城市名不是实体
    if (out.some((o) => o.name === clean)) return;
    out.push({ name: clean, city });
  };
  // 1) 城市前缀实体：必须截到常见实体后缀为止（"武汉玩""武汉的景点"这类碎句不成节点）
  for (const g of GAZETTEER) {
    const re = new RegExp(
      g.name +
        "[\\u4e00-\\u9fa5]{0,8}?(?:博物院|博物馆|故宫|纪念馆|美术馆|古城|古镇|湖|山|塔|寺|祠|堂|庙|泉|园|楼|阁|桥|街|巷|遗址|陵|窟|洞|岛|城墙|大桥|大学|故居)",
      "g"
    );
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      // 剥掉城市名与中间的「的/之」，只留实体本体（"成都的杜甫草堂"→"杜甫草堂"）；
      // 剥完太短则保留全匹配（"武汉大学"不能剥成"大学"）
      const stripped = m[0].replace(new RegExp("^" + g.name + "(?:的|之)?"), "");
      add(stripped.length >= 3 ? stripped : m[0], g.id);
      if (out.length >= 6) return out;
    }
  }
  // 2) 博物馆/文物/去处后缀（含城市名的留给第 1 步处理，避免「我想去沈阳故宫」这类脏节点）
  const suf =
    /[\u4e00-\u9fa5]{2,8}?(?:博物院|博物馆|故宫|纪念馆|美术馆)|[\u4e00-\u9fa5]{2,6}(?:青铜鼎|方尊|银壶|金杯|宝幢|帛画|襌衣|瓷碗|玛瑙杯|方升)|[\u4e00-\u9fa5]{2,6}(?:祠|堂|庙|泉|窟|洞|岛)/g;
  let m2: RegExpExecArray | null;
  while ((m2 = suf.exec(text))) {
    if (GAZETTEER.some((g) => m2![0].includes(g.name))) continue;
    add(m2[0]);
  }
  return out.slice(0, 6);
}

/** 文本里提到的城市（gazetteer 优先前缀，其次任意提及） */
function detectCity(text: string): string | undefined {
  for (const g of GAZETTEER) if (text.includes(g.name)) return g.id;
  return undefined;
}

function snippet(text: string, name: string): string {
  const i = text.indexOf(name);
  if (i < 0) return "用户搜索中带出的新节点。";
  const start = Math.max(0, i - 10);
  return text
    .slice(start, i + name.length + 40)
    .replace(/\s+/g, " ")
    .slice(0, 70);
}

interface DynRow {
  id: string;
  type: string;
  name: string;
  city: string | null;
  descr: string | null;
  lng: number | null;
  lat: number | null;
}

export function getDynamic(): { nodes: AtlasNode[]; edges: AtlasEdge[] } {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM atlas_nodes").all() as unknown as DynRow[];
  const nodes: AtlasNode[] = rows.map((r) => ({
    id: r.id,
    type: r.type as NodeType,
    name: r.name,
    city: r.city || undefined,
    desc: r.descr || "用户搜索中带出的新节点。",
    lng: r.lng || undefined,
    lat: r.lat || undefined,
  }));
  const erows = db.prepare("SELECT from_id, to_id, rel, label FROM atlas_edges").all() as unknown as {
    from_id: string;
    to_id: string;
    rel: string;
    label: string | null;
  }[];
  const edges: AtlasEdge[] = erows.map((r) => ({
    from: r.from_id,
    to: r.to_id,
    rel: r.rel as RelType,
    label: r.label || "",
  }));
  return { nodes, edges };
}

/** 静态 + 动态合并（去重）—— 纯函数在 atlas-merge.ts，客户端安全 */
export { mergeAtlas } from "./atlas-merge";

function upsertNode(n: AtlasNode) {
  getDb()
    .prepare(
      "INSERT INTO atlas_nodes(id, type, name, city, descr, lng, lat) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name"
    )
    .run(n.id, n.type, n.name, n.city ?? null, n.desc, n.lng ?? null, n.lat ?? null);
}

function upsertEdge(from: string, to: string, rel: RelType, label: string) {
  const db = getDb();
  const hit = db
    .prepare("SELECT id FROM atlas_edges WHERE from_id=? AND to_id=? AND rel=?")
    .get(from, to, rel);
  if (!hit)
    db.prepare("INSERT INTO atlas_edges(from_id, to_id, rel, label) VALUES(?,?,?,?)").run(
      from,
      to,
      rel,
      label
    );
}

// ---------- 节点成长 Workflow ----------

/** 单个实体的富化结果：类型 / 简介 / 城市 / 建议关系边 */
interface Enrichment {
  type: NodeType;
  desc: string;
  cityId?: string;
  links?: { toId: string; rel: RelType; label: string }[];
}

const ENTITY_TYPES: NodeType[] = ["museum", "relic", "spot"];
const LINK_RELS: RelType[] = ["houses", "theme", "origin", "belongs"];

/** 城市名 → gazetteer id */
function resolveCity(name?: string | null): string | undefined {
  if (!name) return undefined;
  const s = String(name).trim();
  const g = GAZETTEER.find((x) => x.name === s) || GAZETTEER.find((x) => s.includes(x.name));
  return g?.id;
}

/** 已知节点名/别名/id → 节点 id */
function resolveNode(ref?: string | null): string | undefined {
  if (!ref) return undefined;
  const s = String(ref).trim();
  if (!s) return undefined;
  if (ATLAS_NODES.some((n) => n.id === s)) return s;
  if (ALIAS[s]) return ALIAS[s];
  return ATLAS_NODES.find((n) => n.name === s)?.id;
}

/** 启发式富化（demo 模式 / LLM 不可用时的兜底） */
function heuristicEnrich(
  cand: { name: string; city?: string },
  text: string,
  cityMention?: string
): Enrichment {
  const city =
    cand.city ||
    (cityMention && ATLAS_NODES.some((n) => n.id === cityMention && n.type === "city")
      ? cityMention
      : undefined);
  return { type: inferType(cand.name), desc: snippet(text, cand.name), cityId: city };
}

/** LLM 富化：为候选实体生成类型 / 一句话简介 / 城市落点 / 关系建议 */
async function llmEnrich(cands: { name: string }[], text: string): Promise<Map<string, Enrichment> | null> {
  const known = [...new Set([...ATLAS_NODES.map((n) => n.name), ...Object.keys(ALIAS)])]
    .slice(0, 150)
    .join("、");
  const cities = GAZETTEER.map((g) => g.name).join("、");
  const msgs: ChatMsg[] = [
    {
      role: "system",
      content:
        `你是文旅知识图谱「迷蝶」的图谱构建器。用户对话里出现了新实体，请为每个实体输出结构化条目。\n` +
        `type 只能是 museum / relic / spot 之一。\n` +
        `city 只能从这些城市里选（选不出填 null）：${cities}\n` +
        `links.to 只能引用这些已知节点（引用不了就不给 links）：${known}\n` +
        `rel 只能是 houses / theme / origin / belongs 之一。\n` +
        `只输出 JSON 数组，格式：[{"name":"实体名","type":"museum","city":"城市或null","desc":"一句话简介(≤50字)","links":[{"to":"已知节点名","rel":"houses","label":"≤14字关系"}]}]`,
    },
    {
      role: "user",
      content: `对话上下文：${text.slice(0, 400)}\n待处理实体：${cands.map((c) => c.name).join("、")}`,
    },
  ];
  const r = await chat(msgs, { temperature: 0.2 });
  let arr: unknown;
  try {
    arr = extractJson(r.content);
  } catch {
    return null;
  }
  if (!Array.isArray(arr)) return null;
  const out = new Map<string, Enrichment>();
  for (const item of arr) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const name = String(o.name || "").trim();
    if (!cands.some((c) => c.name === name)) continue;
    const type = ENTITY_TYPES.includes(o.type as NodeType) ? (o.type as NodeType) : inferType(name);
    const desc =
      typeof o.desc === "string" && o.desc.trim() ? o.desc.trim().slice(0, 80) : snippet(text, name);
    const cityId = resolveCity(typeof o.city === "string" ? o.city : null);
    const links: NonNullable<Enrichment["links"]> = [];
    if (Array.isArray(o.links)) {
      for (const l of o.links.slice(0, 3)) {
        if (!l || typeof l !== "object") continue;
        const lo = l as Record<string, unknown>;
        const toId = resolveNode(typeof lo.to === "string" ? lo.to : null);
        const rel = LINK_RELS.includes(lo.rel as RelType) ? (lo.rel as RelType) : "theme";
        if (toId) links.push({ toId, rel, label: String(lo.label || "对话关联").slice(0, 20) });
      }
    }
    out.set(name, { type, desc, cityId, links });
  }
  return out.size ? out : null;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error("llm timeout")), ms))]);
}

/** 应用单个实体入图：建节点 + 城市锚点 + 关系边。返回是否新建与边数 */
function applyCandidate(
  cand: { name: string },
  text: string,
  e: Enrichment
): { created: boolean; edges: number } {
  const db = getDb();
  const id = djb2(cand.name);
  if (db.prepare("SELECT id FROM atlas_nodes WHERE id=?").get(id)) return { created: false, edges: 0 };
  let edges = 0;
  const node: AtlasNode = { id, type: e.type, name: cand.name, city: e.cityId, desc: e.desc };
  upsertNode(node);

  // 城市锚点：gazetteer 有坐标 → 真实地图落点（静态城市直接引用，否则建动态城市节点）
  if (e.cityId) {
    const gaz = GAZETTEER.find((g) => g.id === e.cityId)!;
    const isStaticCity = ATLAS_NODES.some((n) => n.id === e.cityId && n.type === "city");
    const cityNodeId = isStaticCity ? e.cityId : "city-" + gaz.id;
    if (!isStaticCity && !db.prepare("SELECT id FROM atlas_nodes WHERE id=?").get(cityNodeId)) {
      upsertNode({
        id: cityNodeId,
        type: "city",
        name: gaz.name,
        desc: "用户搜索中带出的城市。",
        lng: gaz.lng,
        lat: gaz.lat,
      });
    }
    upsertEdge(
      cityNodeId,
      node.id,
      "located",
      `${gaz.name}的${e.type === "museum" ? "博物馆" : e.type === "relic" ? "文物" : "去处"}`
    );
    edges++;
    node.city = cityNodeId;
  }

  // LLM 建议的关系边
  for (const l of e.links || []) {
    if (l.toId === node.id) continue;
    upsertEdge(node.id, l.toId, l.rel, l.label);
    edges++;
  }

  // 启发式主题呼应
  for (const [re, themeId] of THEME_KEYS) {
    if (re.test(cand.name) || re.test(text)) {
      if (ATLAS_NODES.some((n) => n.id === themeId)) {
        upsertEdge(node.id, themeId, "theme", `主题呼应：${cand.name}`);
        edges++;
        break;
      }
    }
  }

  // 启发式馆藏 / 出处（upsertEdge 自带去重，与 LLM 边不冲突）
  if (/出土|现藏|藏于|馆藏/.test(text)) {
    const museumAlias = Object.keys(ALIAS).find(
      (a) => ALIAS[a] && ATLAS_NODES.some((n) => n.id === ALIAS[a] && n.type === "museum") && text.includes(a)
    );
    if (museumAlias && e.type !== "museum") {
      upsertEdge(ALIAS[museumAlias], node.id, "houses", `用户提及：${museumAlias}藏`);
      edges++;
    } else if (e.cityId) {
      const gaz = GAZETTEER.find((g) => g.id === e.cityId);
      const isStaticCity = ATLAS_NODES.some((n) => n.id === e.cityId && n.type === "city");
      upsertEdge(
        node.id,
        isStaticCity ? e.cityId : "city-" + e.cityId,
        "origin",
        `用户提及出处：${gaz?.name || e.cityId}`
      );
      edges++;
    }
  }
  return { created: true, edges };
}

/**
 * 从一段文本（用户消息 + 回复）中吸收新实体与关系（同步、纯启发式、不调 LLM）。
 * 返回新增节点数。
 */
export function ingestAtlas(text: string): number {
  if (!text || text.length < 2) return 0;
  const cityMention = detectCity(text);
  let added = 0;
  for (const cand of discover(text)) {
    if (applyCandidate(cand, text, heuristicEnrich(cand, text, cityMention)).created) added++;
  }
  return added;
}

export interface WorkflowStep {
  name: "discover" | "enrich" | "locate" | "link" | "persist";
  engine?: string;
  detail: string;
}

export interface WorkflowResult {
  added: number;
  edges: number;
  engine: "llm" | "heuristic";
  steps: WorkflowStep[];
}

/**
 * 节点成长 Workflow（五步，每次运行记入 atlas_workflow 表）：
 *  1. discover  启发式发现候选实体（城市前缀 + 博物馆/文物后缀）
 *  2. enrich    LLM 补全类型/简介/城市/关系建议；demo 模式或失败时启发式兜底
 *  3. locate    实体落到 gazetteer 真实城市坐标（动态城市节点 + located 边）
 *  4. link      建关系边（LLM 建议 + 主题呼应 + 馆藏/出处）
 *  5. persist   写入 atlas_nodes / atlas_edges 并记录运行日志
 * @param hints  额外候选实体（联网检索等外部来源提炼的名字，附城市提示）
 */
export async function runAtlasWorkflow(
  text: string,
  hints: { name: string; city?: string }[] = []
): Promise<WorkflowResult> {
  const steps: WorkflowStep[] = [];
  if (!text || text.length < 2) {
    steps.push({ name: "discover", detail: "输入为空，跳过" });
    return { added: 0, edges: 0, engine: "heuristic", steps };
  }

  // 1/5 discover（文本启发式 + 外部 hints）
  const cands = discover(text);
  const knownNames = new Set([...ATLAS_NODES.map((n) => n.name), ...Object.keys(ALIAS)]);
  for (const h of hints) {
    if (cands.length >= 8) break;
    const clean = h.name.trim();
    if (clean.length < 3 || clean.length > 16) continue;
    if (STOP.test(clean) || knownNames.has(clean)) continue;
    if (GAZETTEER.some((g) => g.name === clean)) continue;
    if (cands.some((c) => c.name === clean)) continue;
    cands.push({ name: clean, city: h.city });
  }
  steps.push({
    name: "discover",
    detail: cands.length ? `发现候选实体：${cands.map((c) => c.name).join("、")}` : "未发现新实体",
  });
  if (!cands.length) return { added: 0, edges: 0, engine: "heuristic", steps };

  // 2/5 enrich —— LLM 优先，demo/失败启发式兜底
  let engine: WorkflowResult["engine"] = "heuristic";
  let enriched = new Map<string, Enrichment>();
  if (isConfigured()) {
    try {
      const m = await withTimeout(llmEnrich(cands, text), 25_000);
      if (m) {
        enriched = m;
        engine = "llm";
      }
    } catch {
      /* LLM 不可用 → 启发式 */
    }
  }
  const cityMention = detectCity(text);
  for (const c of cands)
    if (!enriched.has(c.name)) enriched.set(c.name, heuristicEnrich(c, text, cityMention));
  steps.push({
    name: "enrich",
    engine,
    detail:
      engine === "llm"
        ? `大模型完成 ${enriched.size} 个实体的类型/简介/关系建议`
        : "演示模式或 LLM 不可用：启发式推断",
  });

  // 3/5 locate + 4/5 link + 5/5 persist
  let added = 0;
  let edges = 0;
  let located = 0;
  for (const c of cands) {
    const e = enriched.get(c.name)!;
    const r = applyCandidate(c, text, e);
    if (r.created) {
      added++;
      edges += r.edges;
      if (e.cityId) located++;
    }
  }
  steps.push({ name: "locate", detail: located ? `${located} 个实体落到真实城市坐标` : "无城市可定位" });
  steps.push({ name: "link", detail: `建立 ${edges} 条关系边` });
  steps.push({ name: "persist", detail: `新增 ${added} 个节点` });

  // 运行日志（/api/atlas/workflow 可查看）
  try {
    getDb()
      .prepare("INSERT INTO atlas_workflow(input, steps, engine, added) VALUES(?,?,?,?)")
      .run(text.slice(0, 400), JSON.stringify(steps), engine, added);
  } catch {
    /* 日志失败不影响主流程 */
  }
  return { added, edges, engine, steps };
}

/** 最近的 workflow 运行记录 */
export function getWorkflowLog(
  limit = 20
): { id: number; input: string; steps: WorkflowStep[]; engine: string; added: number; created_at: string }[] {
  const rows = getDb()
    .prepare(
      "SELECT id, input, steps, engine, added, created_at FROM atlas_workflow ORDER BY id DESC LIMIT ?"
    )
    .all(limit) as unknown as {
    id: number;
    input: string;
    steps: string;
    engine: string;
    added: number;
    created_at: string;
  }[];
  return rows.map((r) => {
    let steps: WorkflowStep[] = [];
    try {
      steps = JSON.parse(r.steps);
    } catch {
      /* 脏数据忽略 */
    }
    return { id: r.id, input: r.input, steps, engine: r.engine, added: r.added, created_at: r.created_at };
  });
}
