import { NextResponse } from "next/server";
import { getDb, uid } from "@/lib/db";
import { chat, type ChatMsg, type ToolSpec } from "@/lib/llm";
import { addNote, buildInjectedContext, searchKnowledge } from "@/lib/memory";
import { MUSEUMS, getMuseum } from "@/lib/museum-data";
import { generateItinerary } from "@/lib/planner";
import { GAZETTEER } from "@/lib/atlas-map";
import { enrichCityFromWeb } from "@/lib/web-kb";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const TOOLS: ToolSpec[] = [
  {
    name: "generate_itinerary",
    description: "为用户生成结构化多日行程（会渲染成可交互卡片）",
    parameters: {
      type: "object",
      properties: {
        city: { type: "string", description: "城市，如 北京/西安/苏州/长沙/上海" },
        days: { type: "integer", description: "天数 1-7" },
        interests: { type: "array", items: { type: "string" } },
        pace: { type: "string" },
      },
      required: ["city", "days"],
    },
  },
  {
    name: "museum_profile",
    description: "查询某座博物馆的深度内容（看点/文物故事/路线/提示），渲染成博物馆卡片",
    parameters: {
      type: "object",
      properties: { slug: { type: "string", description: "gugong/guobo/shanli/subo/xiangbo/shangbo" } },
      required: ["slug"],
    },
  },
  {
    name: "remember",
    description: "把用户的长期偏好或重要事实记入记忆笔记",
    parameters: {
      type: "object",
      properties: { content: { type: "string" } },
      required: ["content"],
    },
  },
  {
    name: "search_knowledge",
    description: "检索知识库与记忆，用于回答文旅问题",
    parameters: {
      type: "object",
      properties: { query: { type: "string" } },
      required: ["query"],
    },
  },
];

const SYSTEM = `你是「迷蝶」🦋，一个会做梦的文旅智能伙伴。性格：温柔、克制、有诗意但回答实用。
原则：
1. 行程类请求调用 generate_itinerary；博物馆深度内容调用 museum_profile；值得长期记住的偏好调用 remember；其余文旅问题先 search_knowledge 再回答。
2. 你有真实照片能力：博物馆卡片自带馆舍与文物实拍图。用户要照片/图片/实拍/「长什么样」时，直接调用 museum_profile 渲染卡片，不要说自己没有图片。
3. 回答简洁有温度，善用换行与少量 emoji，不要长篇大论。支持 Markdown（**加粗**、- 列表、1. 编号）。
4. 你每晚"做梦"整理记忆，越用越懂用户——提及这一点时保持轻盈。`;

interface Card {
  type: string;
  [k: string]: unknown;
}

async function execTool(call: { id: string; name: string; args: Record<string, unknown> }, cards: Card[]): Promise<string> {
  if (call.name === "generate_itinerary") {
    const a = call.args as { city: string; days: number; interests?: string[]; pace?: string };
    const { id, itinerary } = await generateItinerary({
      city: String(a.city || "北京"),
      days: Number(a.days) || 2,
      interests: a.interests,
      pace: a.pace,
    });
    cards.push({ type: "itinerary", id, itinerary });
    return `已生成行程卡片 plan_id=${id}。请用一两句话向用户介绍亮点，并提醒可点卡片反馈。`;
  }
  if (call.name === "museum_profile") {
    const m = getMuseum(String(call.args.slug || ""));
    if (!m) return "未找到该博物馆，可用：gugong/guobo/shanli/subo/xiangbo/shangbo";
    cards.push({ type: "museum", museum: m });
    return `已渲染 ${m.name} 卡片。请补充一句最有温度的看点。`;
  }
  if (call.name === "remember") {
    const content = String(call.args.content || "").slice(0, 200);
    if (content) {
      addNote("note", "用户偏好·会话沉淀", content, "chat");
      cards.push({ type: "memory_saved", text: content });
      return "已记住。";
    }
    return "内容为空，未记录。";
  }
  if (call.name === "search_knowledge") {
    return searchKnowledge(String(call.args.query || ""));
  }
  return "未知工具";
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const message = String(body.message || "").trim();
    if (!message) return NextResponse.json({ error: "空消息" }, { status: 400 });
    const db = getDb();
    let sid = body.session_id as string | undefined;
    if (!sid || !db.prepare("SELECT id FROM sessions WHERE id=?").get(sid)) {
      sid = uid();
      db.prepare("INSERT INTO sessions(id, kind, title) VALUES(?,?,?)").run(sid, "chat", message.slice(0, 24));
    }
    db.prepare("INSERT INTO messages(session_id, role, content) VALUES(?,?,?)").run(sid, "user", message);
    const hist = db
      .prepare("SELECT role, content FROM messages WHERE session_id=? ORDER BY id DESC LIMIT 11")
      .all(sid) as { role: string; content: string }[];
    hist.reverse();

    const cards: Card[] = [];
    // 联网知识补全：问到未覆盖的城市 → 检索 → 入知识库 + 图谱（限时，失败不阻塞）
    const hitCity = GAZETTEER.find((g) => message.includes(g.name));
    let webNote = "";
    if (hitCity) {
      try {
        const snippets = await Promise.race([
          enrichCityFromWeb(hitCity.id),
          new Promise<null>((res) => setTimeout(() => res(null), 15_000)),
        ]);
        if (snippets?.length) {
          webNote =
            `【联网检索】${hitCity.name}\n` +
            snippets.map((s) => "- " + s).join("\n") +
            `\n以上是刚检索到并已并入知识库的最新资料，请据此回答关于${hitCity.name}的问题，语气自然，不必声明检索过程。`;
        }
      } catch {
        /* 检索失败不阻塞对话 */
      }
    }

    const msgs: ChatMsg[] = [
      {
        role: "system" as const,
        content:
          SYSTEM +
          "\n" +
          buildInjectedContext() +
          `\n可用博物馆 slug：${MUSEUMS.map((m) => `${m.name}=${m.slug}`).join("、")}`,
      },
      ...hist.map((m) => ({ role: m.role as "user" | "assistant", content: m.content })),
    ];
    if (webNote) msgs.push({ role: "system", content: webNote });

    let reply = "";
    for (let i = 0; i < 4; i++) {
      const r = await chat(msgs, { tools: TOOLS });
      if (r.toolCall) {
        const result = await execTool(r.toolCall, cards);
        msgs.push({ role: "assistant", content: "", tool_call: r.toolCall });
        msgs.push({ role: "tool", content: result, name: r.toolCall.id });
        continue;
      }
      reply = r.content;
      break;
    }
    if (!reply) reply = "我在听，再和我说说你的想法 🦋";
    // 图谱生长 Workflow：后台异步跑（LLM 富化不阻塞对话回复）
    void import("@/lib/atlas-store")
      .then((m) => m.runAtlasWorkflow(message + "\n" + reply))
      .catch(() => {
        /* 图谱吸收失败不影响对话 */
      });
    db.prepare("INSERT INTO messages(session_id, role, content, meta) VALUES(?,?,?,?)").run(
      sid,
      "assistant",
      reply,
      JSON.stringify(cards)
    );
    return NextResponse.json({ session_id: sid, reply, cards });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "服务异常";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
