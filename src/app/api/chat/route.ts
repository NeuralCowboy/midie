import { NextResponse } from "next/server";
import { getDb, uid } from "@/lib/db";
import { chatStream, type ChatMsg, type ToolSpec } from "@/lib/llm";
import { addNote, buildInjectedContext, searchKnowledge } from "@/lib/memory";
import { MUSEUMS, getMuseum } from "@/lib/museum-data";
import { generateItinerary } from "@/lib/planner";
import { GAZETTEER } from "@/lib/atlas-map";
import { enrichCityCached, isCityCovered } from "@/lib/web-kb";
import { searchImages, searchWeb } from "@/lib/web";
import { queryTrains } from "@/lib/transport";
import { resolveTravelDate } from "@/lib/date-guard";
import { findPhotoSubject } from "@/lib/photo-subject";
import {
  detectCities,
  parseTripDays,
  parseTransport,
  hasTransportIntent,
} from "@/lib/demo-brain";
import { logEvent } from "@/lib/log";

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
        budget: { type: "string", description: "用户明确给出的预算，保留币种和人均或总额口径" },
        companions: { type: "string", description: "同行人员" },
        notes: { type: "string", description: "用户提出的必去、禁忌及时间限制" },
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
  {
    name: "show_photos",
    description:
      "为任意城市/景点/文物/美食展示真实照片（联网检索，不限于六座博物馆）。用户追问照片（「有照片吗」「照片呢」）时，query 沿用对话中最近提到的城市/景点主体",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "图片检索词，如「黄鹤楼」「热干面」「越王勾践剑」" },
        title: { type: "string", description: "卡片标题，如「黄鹤楼实拍」" },
      },
      required: ["query"],
    },
  },
  {
    name: "query_transport",
    description:
      "实时查询城市间交通：火车/高铁走 12306 官网余票接口；飞机/汽车联网检索参考信息。用户问「怎么走/车次/高铁/机票」时调用",
    parameters: {
      type: "object",
      properties: {
        from: { type: "string", description: "出发城市，如 武汉" },
        to: { type: "string", description: "到达城市，如 长沙" },
        date: { type: "string", description: "出发日期 YYYY-MM-DD，缺省为明天" },
        mode: { type: "string", enum: ["train", "plane", "bus"], description: "默认 train" },
      },
      required: ["from", "to"],
    },
  },
];

const SYSTEM = `你是「迷蝶」🦋，一个会做梦的文旅智能伙伴。性格：温柔、克制、有诗意但回答实用。
原则：
1. 行程类请求调用 generate_itinerary；博物馆深度内容调用 museum_profile；值得长期记住的偏好调用 remember；其余文旅问题先 search_knowledge 再回答。
2. 你有真实照片能力：六座博物馆卡片自带馆舍与文物实拍；**任意**城市/景点/文物/美食要照片时调用 show_photos（query=名字）。用户要照片/图片/实拍/「结合照片讲讲」时，直接调用对应工具渲染卡片，绝不要说自己没有图片能力。
3. 回答简洁有温度，善用换行与少量 emoji，不要长篇大论。格式必须纯文本：禁止一切 Markdown 语法（**加粗**、# 标题、| 表格、--- 分隔线、> 引用、\`代码\`）；列举用「·」或「1.」加换行；对比信息分行写，如「G1105 — 06:53 到 08:29 — 二等 ¥159」。
4. 你每晚"做梦"整理记忆，越用越懂用户——提及这一点时保持轻盈。
5. 用户问两地怎么走/车次/高铁/机票/汽车时调用 query_transport：火车走 12306 官网实时余票+票价，渲染成车次卡片；飞机/汽车返回联网参考。绝不要凭空编造车次时刻与票价。
6. 用户给出安排（如「上午到/预算 X 元/几点前出发/想省钱」）时，基于车次卡片的时刻与 prices 字段挑最合适的 1-2 趟并说明理由；需要多段路线时分别调用 query_transport 再组合成完整行程。
7. 卡片只能由工具调用真实产生：没有调用工具就没有卡片，严禁回复「照片卡片出来了/已渲染」这类与事实不符的话；工具返回没检索到时如实告知用户。用户追问照片且本条消息没有具体主体时，沿用对话里最近提到的城市/景点作为 query 调用 show_photos。
8. 严禁输出内心独白或推理过程（如「用户是…爱好者」「我应该调用…工具」），直接给出面向用户的回答。`;

/** 工具执行时推给前端的等待文案 */
const TOOL_STATUS: Record<string, string> = {
  generate_itinerary: "正在为你编排行程…",
  museum_profile: "正在翻阅馆藏档案…",
  remember: "记在小本本上…",
  search_knowledge: "正在检索知识库…",
  show_photos: "正在检索实拍照片…",
  query_transport: "正在查询实时车次…",
};

interface Card {
  type: string;
  [k: string]: unknown;
}

async function execTool(
  call: { id: string; name: string; args: Record<string, unknown> },
  cards: Card[]
): Promise<string> {
  if (call.name === "generate_itinerary") {
    const a = call.args as { city: string; days: number; interests?: string[]; pace?: string };
    const { id, itinerary } = await generateItinerary({
      city: String(a.city || "北京"),
      days: Number(a.days) || 2,
      interests: a.interests,
      pace: a.pace,
      budget: typeof call.args.budget === "string" ? call.args.budget : undefined,
      companions: typeof call.args.companions === "string" ? call.args.companions : undefined,
      notes: typeof call.args.notes === "string" ? call.args.notes : undefined,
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
  if (call.name === "show_photos") {
    const q = String(call.args.query || "").trim();
    const title = String(call.args.title || q).trim();
    if (!q) return "检索词为空。";
    const photos = await searchImages(q, 4);
    if (!photos.length) return `没检索到「${q}」的照片，请直接用文字讲解，并可建议用户自行搜索。`;
    cards.push({ type: "photos", title, photos });
    return `已渲染「${title}」的实拍照片卡片。请用一两句话结合照片讲最有意思的细节，不要罗列卡片里的文字。`;
  }
  if (call.name === "query_transport") {
    const a = call.args as { from?: string; to?: string; date?: string; mode?: string };
    const from = String(a.from || "")
      .replace(/市$/, "")
      .trim();
    const to = String(a.to || "")
      .replace(/市$/, "")
      .trim();
    const mode = a.mode === "plane" || a.mode === "bus" ? a.mode : "train";
    if (!from || !to) return "缺少出发/到达城市。";
    // 日期兜底：模型给的日期只在 [今天, 今天+30] 内才采信，否则用明天（防幻觉日期）
    const date = resolveTravelDate(String(a.date || ""));
    if (mode === "train") {
      const trains = await queryTrains(from, to, date).catch(() => []);
      if (trains.length) {
        cards.push({ type: "trains", from, to, date, trains });
        const digest = trains
          .map(
            (t) =>
              `${t.trainNo} ${t.dep}→${t.arr} ${
                t.prices
                  ?.slice(0, 3)
                  .map((p) => `${p.label}¥${p.price}`)
                  .join(" ") || "无价"
              }`
          )
          .join("；");
        return `已渲染 ${date} ${from}→${to} 实时车次卡片（12306 官网），共 ${trains.length} 趟。完整车次数据（时刻+各席别票价）：${digest}。若用户给了时间/预算/偏好约束，请从中挑出最合适的 1-2 趟，引用具体车次号与票价并说明理由；提醒余票与票价实时变动、以官网为准。`;
      }
      const rs = await searchWeb(`${from} 到 ${to} 火车 高铁 车次`, 4);
      return `12306 没查到 ${from}→${to} 当日直达车次。网页参考：${
        rs
          .map((r) => `${r.title}：${r.snippet}`)
          .join("；")
          .slice(0, 400) || "无"
      }。请告知用户可考虑中转或换日期。`;
    }
    const rs = await searchWeb(
      mode === "plane" ? `${from} 到 ${to} 航班 直飞` : `${from} 到 ${to} 汽车 客运 班次`,
      5
    );
    if (!rs.length)
      return `没查到 ${from}→${to} 的${mode === "plane" ? "航班" : "汽车"}信息，建议用户上航司/客运站官网核实。`;
    return `${mode === "plane" ? "航班" : "汽车"}参考（联网检索）：${rs
      .map((r) => `${r.title}：${r.snippet}`)
      .join("；")
      .slice(0, 500)}。请据此回答，并说明实时票价以官网为准。`;
  }
  return "未知工具";
}

/**
 * 对话主接口：SSE 流式响应。
 * 事件协议（每行 `data: {json}`，空行分隔）：
 *   {t:"meta", session_id}          会话就绪（最先推送）
 *   {t:"status", text}              阶段提示（检索/工具执行中）
 *   {t:"delta", text}               回复文本块（实时上屏）
 *   {t:"card", card}                工具产出的卡片（行程/博物馆/车次/照片…）
 *   {t:"done", session_id, reply, cards}  收尾（reply 为全文，cards 为全部卡片）
 *   {t:"error", message}            失败
 */
export async function POST(req: Request) {
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (obj: Record<string, unknown>) => {
        try {
          controller.enqueue(enc.encode(`data: ${JSON.stringify(obj)}\n\n`));
        } catch {
          /* 客户端已断开，静默停推 */
        }
      };
      const t0 = Date.now();
      const reqId = uid();
      try {
        const body = await req.json();
        const message = String(body.message || "").trim();
        if (!message) {
          emit({ t: "error", message: "空消息" });
          return;
        }
        const db = getDb();
        let sid = body.session_id as string | undefined;
        if (!sid || !db.prepare("SELECT id FROM sessions WHERE id=?").get(sid)) {
          sid = uid();
          db.prepare("INSERT INTO sessions(id, kind, title) VALUES(?,?,?)").run(
            sid,
            "chat",
            message.slice(0, 24)
          );
        }
        db.prepare("INSERT INTO messages(session_id, role, content) VALUES(?,?,?)").run(sid, "user", message);
        emit({ t: "meta", session_id: sid });
        const hist = db
          .prepare("SELECT role, content FROM messages WHERE session_id=? ORDER BY id DESC LIMIT 11")
          .all(sid) as { role: string; content: string }[];
        hist.reverse();

        const cards: Card[] = [];
        // 联网知识补全：问到未覆盖的城市 → 检索 → 入知识库 + 图谱（6s 限时 + 30 分钟缓存，失败不阻塞）
        // 已覆盖城市（静态+动态图谱足够）零检索直达，也不发误导性状态行
        const hitCity = GAZETTEER.find((g) => message.includes(g.name));
        let webNote = "";
        if (hitCity && !isCityCovered(hitCity.id)) {
          emit({ t: "status", text: `正在检索${hitCity.name}的最新资料…` });
          try {
            const snippets = await Promise.race([
              enrichCityCached(hitCity.id),
              new Promise<null>((res) => setTimeout(() => res(null), 6_000)),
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
              `\n今天日期：${new Date().toISOString().slice(0, 10)}` +
              "\n" +
              buildInjectedContext() +
              `\n可用博物馆 slug：${MUSEUMS.map((m) => `${m.name}=${m.slug}`).join("、")}`,
          },
          ...hist.map((m) => ({ role: m.role as "user" | "assistant", content: m.content })),
        ];
        if (webNote) msgs.splice(1, 0, { role: "system", content: webNote });

        // 主循环：最多 4 轮工具调用；每轮文本实时流式推送，卡片产出即时下发
        let allText = "";
        const appendText = (s: string) => {
          if (s) allText += (allText ? "\n\n" : "") + s;
        };
        for (let i = 0; i < 4; i++) {
          const r = await chatStream(msgs, { tools: TOOLS }, (chunk) => emit({ t: "delta", text: chunk }));
          if (r.toolCall) {
            appendText(r.content);
            emit({ t: "status", text: TOOL_STATUS[r.toolCall.name] || "正在处理…" });
            const before = cards.length;
            const tTool = Date.now();
            const result = await execTool(r.toolCall, cards);
            logEvent("tool", {
              reqId,
              name: r.toolCall.name,
              ms: Date.now() - tTool,
              cards: cards.length - before,
            });
            for (const c of cards.slice(before)) emit({ t: "card", card: c });
            msgs.push({ role: "assistant", content: "", tool_call: r.toolCall });
            msgs.push({ role: "tool", content: result, name: r.toolCall.id });
            continue;
          }
          appendText(r.content);
          break;
        }
        const reply = allText.trim() ? allText : "我在听，再和我说说你的想法 🦋";

        // 照片兜底：用户有看图意图、但模型没调用 show_photos 时，服务端自动补卡
        const photoIntent = /照片|图片|实拍|有图|图呢|配图|看照片/.test(message);
        if (photoIntent && !cards.some((c) => c.type === "photos")) {
          const q = findPhotoSubject(message, hist);
          if (q) {
            try {
              let photos = await searchImages(q, 4);
              // 裸城市名可能无结果，补「风景」后缀重试一次
              if (!photos.length && q.length <= 6) photos = await searchImages(q + " 风景", 4);
              if (photos.length) {
                const card: Card = { type: "photos", title: `${q} 实拍`, photos };
                cards.push(card);
                emit({ t: "card", card });
              }
            } catch {
              /* 兜底失败不阻塞 */
            }
          }
        }
        // 博物馆卡兜底：消息点名馆藏博物馆、模型却没调工具时自动补卡（与照片兜底同理）
        if (!cards.some((c) => c.type === "museum") && /博物馆|博物院/.test(message)) {
          const m = MUSEUMS.find((mm) => message.includes(mm.name));
          if (m) {
            const card: Card = { type: "museum", museum: m };
            cards.push(card);
            emit({ t: "card", card });
          }
        }
        // 行程卡兜底：明确规划意图 + 识别出城市、模型却没调工具时自动编排（真实模型偶发漏调工具）
        if (!cards.some((c) => c.type === "itinerary") && /规划|行程|安排|玩法|几天|玩几天/.test(message)) {
          const cities = detectCities(message);
          if (cities.length) {
            try {
              const days = parseTripDays(message) ?? 2;
              const { id, itinerary } = await generateItinerary({ city: cities[0], days });
              const card: Card = { type: "itinerary", id, itinerary };
              cards.push(card);
              emit({ t: "card", card });
              logEvent("itinerary_safety_net", { reqId, city: cities[0], days });
            } catch {
              /* 兜底失败不阻塞回复 */
            }
          }
        }
        // 记忆兜底：明确要求记住、模型却没调 remember 时自动落库（回复里「记下了」才有事实支撑）
        if (!cards.some((c) => c.type === "memory_saved") && /记住|记一下|记下|帮我记|别忘了/.test(message)) {
          const content = message.replace(/^(请|帮我|麻烦)?(记住|记一下|记下|别忘了)[:：,，]?\s*/, "").slice(0, 200);
          if (content) {
            addNote("note", "用户偏好·会话沉淀", content, "chat");
            const card: Card = { type: "memory_saved", text: content };
            cards.push(card);
            emit({ t: "card", card });
            logEvent("remember_safety_net", { reqId });
          }
        }
        // 车次兜底：明确交通意图 + 解析出两城、模型却没调 query_transport 时自动查 12306
        if (!cards.some((c) => c.type === "trains") && hasTransportIntent(message)) {
          const tp = parseTransport(message);
          if (tp) {
            try {
              const before = cards.length;
              await execTool(
                { id: "safety_net_t", name: "query_transport", args: { from: tp.from, to: tp.to, mode: tp.mode, ...(tp.date ? { date: tp.date } : {}) } },
                cards
              );
              if (cards.length > before) {
                for (const c of cards.slice(before)) emit({ t: "card", card: c });
                logEvent("transport_safety_net", { reqId, from: tp.from, to: tp.to });
              }
            } catch {
              /* 兜底失败不阻塞回复 */
            }
          }
        }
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
        logEvent("chat_done", { reqId, ms: Date.now() - t0, cards: cards.length, reply_len: reply.length });
        emit({ t: "done", session_id: sid, reply, cards });
      } catch (e) {
        logEvent(
          "chat_error",
          { reqId, ms: Date.now() - t0, err: e instanceof Error ? e.message : String(e) },
          "error"
        );
        emit({ t: "error", message: e instanceof Error ? e.message : "服务异常" });
      } finally {
        try {
          controller.close();
        } catch {
          /* 已关闭 */
        }
      }
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
