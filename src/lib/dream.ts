import { reflect } from "../agent/store";
import { getDb, getSettings, uid } from "./db";
import { chat, extractJson, isConfigured } from "./llm";
import {
  addNote,
  activeEntries,
  activeSkills,
  getTaste,
  learnFromSignals,
  recentSignals,
  updateTaste,
  upsertSkill,
  type Layer,
  type SignalRow,
} from "./memory";

export interface DreamChange {
  op: "add" | "correct" | "merge" | "promote" | "archive";
  layer: Layer;
  title: string;
  content: string;
  reason: string;
}

export interface DreamReport {
  id: string;
  created_at: string;
  summary: string;
  insights: string[];
  changes: DreamChange[];
  gaps: string[];
  applied: boolean;
  mode: string;
}

/** 迷蝶之梦：回放会话与记忆 → 纠错/合并/提升/补缺 → 产出新记忆 */
export async function runDream(): Promise<DreamReport> {
  const db = getDb();
  reflect();
  const last = db.prepare("SELECT created_at FROM dream_reports ORDER BY created_at DESC LIMIT 1").get() as
    { created_at: string } | undefined;
  const since = last ? last.created_at : "1970-01-01";
  const msgs = db
    .prepare(
      "SELECT s.title, m.role, m.content FROM messages m JOIN sessions s ON s.id=m.session_id WHERE m.created_at > ? ORDER BY m.id LIMIT 80"
    )
    .all(since) as { title: string; role: string; content: string }[];
  const transcript = msgs.map((m) => `[${m.title}] ${m.role}: ${m.content.slice(0, 300)}`).join("\n");
  const memories = activeEntries();
  const signals = recentSignals();
  learnFromSignals();

  let report: Omit<DreamReport, "id" | "created_at" | "applied" | "mode">;
  const mode = isConfigured() ? "llm" : "demo";
  if (isConfigured()) {
    report = await llmDream(transcript, memories, signals);
  } else {
    report = demoDream(transcript, memories, signals);
  }

  const id = uid();
  db.prepare(
    "INSERT INTO dream_reports(id, summary, insights, changes, gaps, applied, mode) VALUES(?,?,?,?,?,?,?)"
  ).run(
    id,
    report.summary,
    JSON.stringify(report.insights),
    JSON.stringify(report.changes),
    JSON.stringify(report.gaps),
    0,
    mode
  );

  const s = getSettings();
  if (s.autoDream) applyDream(id);
  return { id, created_at: new Date().toISOString(), ...report, applied: !!s.autoDream, mode };
}

async function llmDream(
  transcript: string,
  memories: { layer: string; title: string; content: string }[],
  signals: SignalRow[]
): Promise<Omit<DreamReport, "id" | "created_at" | "applied" | "mode">> {
  const sys = `你是文旅智能体「迷蝶」的做梦进程。参考 Anthropic dreaming 思路：回看会话转录与现有记忆，做五种动作——correct(纠错)/merge(合并)/promote(提升到启动上下文)/add(新增洞见)/archive(归档过时)。
输出纯 JSON：{"summary":string,"insights":[string],"changes":[{"op":..,"layer":"note|wiki|context","title":string,"content":string,"reason":string}],"gaps":[string]}
summary 用第一人称、像梦境日记；insights 是跨会话才能看到的模式（特别注意从隐式行为信号里读出的兴趣）；changes 不超过 8 条；gaps 是知识缺口。`;
  const user = `【近期会话转录】\n${transcript || "（暂无）"}\n\n【现有记忆】\n${
    memories.map((m) => `(${m.layer}) ${m.title}: ${m.content}`).join("\n") || "（暂无）"
  }\n\n【隐式行为信号】(expand=展开细看 dwell=停留 mention=提及)\n${
    signals
      .slice(0, 60)
      .map((s) => `${s.kind}:${s.item}${s.city ? `(${s.city})` : ""}`)
      .join("\n") || "（暂无）"
  }`;
  const r = await chat(
    [
      { role: "system", content: sys },
      { role: "user", content: user },
    ],
    { temperature: 0.4 }
  );
  const p = extractJson(r.content) as Partial<DreamReport>;
  return {
    summary: p.summary || "今夜无梦，记忆整洁。",
    insights: p.insights || [],
    changes: (p.changes || []).filter((c) => c.title && c.content).slice(0, 8),
    gaps: p.gaps || [],
  };
}

function demoDream(
  transcript: string,
  memories: { layer: string; title: string; content: string }[],
  signals: SignalRow[]
): Omit<DreamReport, "id" | "created_at" | "applied" | "mode"> {
  const insights: string[] = [];
  const changes: DreamChange[] = [];
  const gaps: string[] = [];

  const expands = signals.filter((s) => s.kind === "expand").map((s) => s.item);
  const dwells = signals.filter((s) => s.kind === "dwell" || s.kind === "mention").map((s) => s.item);
  const liked = [...new Set([...expands, ...dwells])];
  if (liked.length) {
    insights.push(`我注意到你反复展开、停留于「${liked.slice(0, 3).join("、")}」——心动是藏不住的。`);
    changes.push({
      op: "add",
      layer: "note",
      title: "偏好观察：心动清单",
      content: `用户细看/停留过：${liked.slice(0, 6).join("、")}。后续规划优先同类主题与节奏。`,
      reason: "dream 从隐式信号提炼",
    });
  }
  const cityMentions = [...new Set(signals.filter((s) => s.city).map((s) => s.city as string))];
  if (cityMentions.length) {
    insights.push(`「${cityMentions.slice(0, 3).join("、")}」在你的行为里出现得最多，我把它们的权重提高了。`);
  }
  const text = transcript.toLowerCase();
  const cities = ["北京", "西安", "苏州", "长沙", "上海"].filter((c) => text.includes(c));
  if (cities.length) {
    insights.push(`近期对话集中在 ${cities.join("、")}，我把这些城市的 wiki 权重提高了。`);
    for (const c of cities) {
      if (!memories.find((m) => m.title.includes(c))) {
        changes.push({
          op: "add",
          layer: "wiki",
          title: `${c}·梦境补全`,
          content: `近期用户关注${c}，建议补充该城小众路线与夜游信息。`,
          reason: "gap fill",
        });
      }
    }
  } else {
    insights.push("今晚的对话比较安静，记忆保持整洁。");
  }
  if (!memories.some((m) => m.layer === "context" && m.title.includes("节奏"))) {
    changes.push({
      op: "promote",
      layer: "context",
      title: "规划节奏提示",
      content: "默认节奏适中；博物馆类安排上午，日落机位安排傍晚。",
      reason: "从沉淀技能提升",
    });
  }
  gaps.push("知识库暂缺各城市夜游/夜场信息", "暂无用户实际到访时间数据");
  return {
    summary:
      "夜里，我把今天的对话重新翻了一遍。" +
      (liked.length ? `你停留过的名字，在记忆里变得比昨天更清楚。` : "") +
      (cities.length ? `${cities.join("和")}的轮廓在记忆里亮了起来。` : "") +
      "我把重复的合并、过时的归档，留了一点空白，等明天的对话来填。",
    insights,
    changes,
    gaps,
  };
}

/** 应用一场梦：写入记忆（输入不可变原则 → 旧条目归档而非删除） */
export function applyDream(id: string) {
  const db = getDb();
  const row = db.prepare("SELECT * FROM dream_reports WHERE id=?").get(id) as RawDream | undefined;
  if (!row || row.applied) return;
  const changes = JSON.parse(row.changes) as DreamChange[];
  for (const ch of changes) {
    if (ch.op === "archive" || ch.op === "correct" || ch.op === "merge") {
      db.prepare("UPDATE memory_entries SET status='archived' WHERE title=? AND status='active'").run(
        ch.title
      );
      if (ch.op !== "archive") addNote(ch.layer, ch.title, ch.content, "dream", undefined, id);
    } else if (ch.op === "promote") {
      if (ch.title === "规划节奏提示")
        upsertSkill(
          "博物馆排期",
          "规划含博物馆的行程",
          "博物馆放上午（人少、光线好），下午安排户外或 citywalk，傍晚安排日落机位。",
          0.1
        );
      addNote("context", ch.title, ch.content, "dream", undefined, id);
    } else {
      addNote(ch.layer, ch.title, ch.content, "dream", undefined, id);
    }
  }
  db.prepare("UPDATE dream_reports SET applied=1 WHERE id=?").run(id);
}

interface RawDream {
  id: string;
  created_at: string;
  summary: string;
  insights: string;
  changes: string;
  gaps: string;
  applied: number;
  mode: string;
}

export function listDreams(): (Omit<DreamReport, "insights" | "changes" | "gaps"> & {
  insights: string[];
  changes: DreamChange[];
  gaps: string[];
})[] {
  const rows = getDb()
    .prepare("SELECT * FROM dream_reports ORDER BY created_at DESC LIMIT 30")
    .all() as unknown[];
  return rows.map((r) => {
    const row = r as RawDream;
    return {
      id: row.id,
      created_at: row.created_at,
      summary: row.summary,
      applied: !!row.applied,
      mode: row.mode,
      insights: JSON.parse(row.insights || "[]"),
      changes: JSON.parse(row.changes || "[]"),
      gaps: JSON.parse(row.gaps || "[]"),
    };
  });
}

export function lastDreamAt(): string | null {
  const row = getDb()
    .prepare("SELECT created_at FROM dream_reports ORDER BY created_at DESC LIMIT 1")
    .get() as { created_at: string } | undefined;
  return row?.created_at ?? null;
}

export { activeSkills, getTaste };
