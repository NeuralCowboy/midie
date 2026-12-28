import { getDb, uid } from "./db";
import { MUSEUMS } from "./museum-data";

export type Layer = "note" | "wiki" | "context";

export interface MemoryEntry {
  id: number;
  layer: Layer;
  title: string;
  content: string;
  topic: string | null;
  source: string;
  status: string;
  dream_id: string | null;
  created_at: string;
}

export function addNote(
  layer: Layer,
  title: string,
  content: string,
  source = "chat",
  topic?: string,
  dreamId?: string
): number {
  const db = getDb();
  const r = db
    .prepare("INSERT INTO memory_entries(layer, title, content, topic, source, dream_id) VALUES(?,?,?,?,?,?)")
    .run(layer, title, content, topic ?? null, source, dreamId ?? null);
  return Number(r.lastInsertRowid);
}

export function activeEntries(layer?: Layer): MemoryEntry[] {
  const db = getDb();
  if (layer)
    return db
      .prepare("SELECT * FROM memory_entries WHERE status='active' AND layer=? ORDER BY id")
      .all(layer) as unknown as MemoryEntry[];
  return db
    .prepare("SELECT * FROM memory_entries WHERE status='active' ORDER BY id")
    .all() as unknown as MemoryEntry[];
}

/** 简单关键词检索：按词匹配标题/内容，返回 top N */
export function searchMemory(query: string, n = 6): MemoryEntry[] {
  const words = query
    .replace(/[，。！？、,.!?]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2)
    .slice(0, 6);
  if (!words.length) return [];
  const db = getDb();
  const clauses = words.map(() => "(title LIKE ? OR content LIKE ? OR topic LIKE ?)");
  const params = words.flatMap((w) => [`%${w}%`, `%${w}%`, `%${w}%`]);
  const rows = db
    .prepare(
      `SELECT * FROM memory_entries WHERE status='active' AND (${clauses.join(" OR ")}) ORDER BY id DESC LIMIT ?`
    )
    .all(...params, n) as unknown as MemoryEntry[];
  return rows;
}

/** 注入给 agent 的启动上下文 */
export function buildInjectedContext(): string {
  const ctx = activeEntries("context")
    .map((e) => `- ${e.title}: ${e.content}`)
    .join("\n");
  const taste = getTaste();
  const tasteStr = Object.entries(taste).length
    ? Object.entries(taste)
        .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
        .join("; ")
    : "暂无画像";
  return ctx ? `【启动上下文】\n${ctx}\n【用户偏好画像】\n${tasteStr}` : `【用户偏好画像】\n${tasteStr}`;
}

/** 知识库检索（博物馆 wiki + 记忆） */
export function searchKnowledge(query: string): string {
  const parts: string[] = [];
  const q = query.toLowerCase();
  const hits = MUSEUMS.filter(
    (m) =>
      q.includes(m.slug) ||
      m.name.toLowerCase().includes(q) ||
      m.city.includes(query) ||
      m.tags.some((t) => q.includes(t.toLowerCase())) ||
      m.relics.some((r) => r.name.toLowerCase().includes(q))
  );
  for (const m of hits.slice(0, 2)) {
    parts.push(
      `【博物馆：${m.name}（${m.city}）】\n${m.intro}\n看点：${m.highlights.join("、")}\n` +
        m.relics.map((r) => `· ${r.name}（${r.era}）：${r.story}`).join("\n") +
        `\n路线：${m.routes.map((r) => `${r.name}(${r.duration})`).join("；")}\n提示：${m.tips.join("；")}`
    );
  }
  const mem = searchMemory(query, 4);
  for (const e of mem) parts.push(`【记忆·${e.layer}】${e.title}：${e.content}`);
  return parts.join("\n\n") || "（知识库暂无相关内容）";
}

// ---------- 隐式行为信号 ----------
export type SignalKind = "view" | "expand" | "dwell" | "regenerate" | "mention";

export function recordSignal(
  kind: SignalKind | string,
  item: string,
  city?: string,
  type?: string,
  meta?: string
) {
  getDb()
    .prepare("INSERT INTO signals(kind, item, city, type, meta) VALUES(?,?,?,?,?)")
    .run(kind, item, city ?? null, type ?? null, meta ?? null);
}

export interface SignalRow {
  id: number;
  kind: string;
  item: string;
  city: string | null;
  type: string | null;
  created_at: string;
}

export function recentSignals(n = 300): SignalRow[] {
  return getDb().prepare("SELECT * FROM signals ORDER BY id DESC LIMIT ?").all(n) as unknown as SignalRow[];
}

/** 从隐式信号中潜移默化地学习：展开=强兴趣，停留/提及=弱兴趣 */
export function learnFromSignals(): { liked_items: string[]; liked_cities: string[]; liked_types: string[] } {
  const sigs = recentSignals();
  const score = new Map<string, number>();
  const cityScore = new Map<string, number>();
  const typeScore = new Map<string, number>();
  const WEIGHT: Record<string, number> = { expand: 3, dwell: 2, mention: 1, view: 1, regenerate: 0 };
  for (const s of sigs) {
    const w = WEIGHT[s.kind] ?? 0;
    if (w <= 0) continue;
    score.set(s.item, (score.get(s.item) || 0) + w);
    if (s.city) cityScore.set(s.city, (cityScore.get(s.city) || 0) + w);
    if (s.type) typeScore.set(s.type, (typeScore.get(s.type) || 0) + w);
  }
  const top = (m: Map<string, number>, n: number) =>
    [...m.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, n)
      .map(([k]) => k);
  const patch = {
    liked_items: top(score, 8),
    liked_cities: top(cityScore, 4),
    liked_types: top(typeScore, 3),
  };
  if (patch.liked_items.length || patch.liked_cities.length) updateTaste(patch);
  return patch;
}

// ---------- taste 画像 ----------
export type Taste = Record<string, unknown>;

export function getTaste(): Taste {
  const row = getDb().prepare("SELECT value FROM taste WHERE key='profile'").get() as
    { value: string } | undefined;
  try {
    return row ? JSON.parse(row.value) : {};
  } catch {
    return {};
  }
}

export function setTaste(t: Taste) {
  getDb()
    .prepare(
      "INSERT INTO taste(key, value) VALUES('profile', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value"
    )
    .run(JSON.stringify(t));
}

export function updateTaste(patch: Record<string, unknown>) {
  const t = getTaste();
  setTaste({ ...t, ...patch });
}

// ---------- skills ----------
export interface Skill {
  id: number;
  name: string;
  trigger: string;
  content: string;
  score: number;
  times_used: number;
}

export function activeSkills(): Skill[] {
  return getDb()
    .prepare("SELECT * FROM skills ORDER BY score DESC, times_used DESC")
    .all() as unknown as Skill[];
}

export function upsertSkill(name: string, trigger: string, content: string, scoreDelta = 0.1) {
  const db = getDb();
  const existing = db.prepare("SELECT * FROM skills WHERE name=?").get(name) as Skill | undefined;
  if (existing) {
    db.prepare("UPDATE skills SET content=?, score=score+?, times_used=times_used+1 WHERE id=?").run(
      content,
      scoreDelta,
      existing.id
    );
  } else {
    db.prepare("INSERT INTO skills(name, trigger, content, score) VALUES(?,?,?,?)").run(
      name,
      trigger,
      content,
      0.5
    );
  }
}

// ---------- 种子数据 ----------
export function seedIfNeeded() {
  const db = getDb();
  const count = (db.prepare("SELECT COUNT(*) c FROM memory_entries").get() as { c: number }).c;
  if (count > 0) return;
  // 启动上下文
  addNote(
    "context",
    "索引",
    "本馆知识库覆盖：故宫、国博、陕历博、苏博、湘博、上博；城市：北京/西安/苏州/长沙/上海。用户画像与笔记见其余层。",
    "seed"
  );
  // wiki：每个博物馆一条
  for (const m of MUSEUMS) {
    addNote(
      "wiki",
      m.name,
      `${m.city} · ${m.tags.join("/")}。${m.intro} 看点：${m.highlights.join("、")}。提示：${m.tips[0]}`,
      "seed",
      m.city
    );
  }
  addNote(
    "note",
    "北京 citywalk 经验",
    "景山万春亭看故宫日落是公认机位，冬季 17:00 左右到场。",
    "seed",
    "北京"
  );
  addNote("note", "西安节奏", "兵马俑体量极大，安排整天并请讲解；陕历博与城墙可同日。", "seed", "西安");
}
