import { getSettings } from "./db";
import {
  composeKbAnswer,
  composeMuseumSummary,
  composePlanSummary,
  detectCities,
  hasPhotoIntent,
  hasPlanIntent,
  hasTransportIntent,
  isSelfQuestion,
  matchMuseumSlug,
  parseTransport,
  parseTripDays,
} from "./demo-brain";
import { findPhotoSubject } from "./photo-subject";

export interface ChatMsg {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  name?: string;
  tool_call?: { id: string; name: string; args: Record<string, unknown> };
}

export interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface LlmResult {
  content: string;
  toolCall?: { id: string; name: string; args: Record<string, unknown> };
}

/** 本地/内网端点（http://）通常无需鉴权（vLLM/Ollama 等） */
function needsKey(s: { provider: string; baseUrl: string }): boolean {
  return !(
    s.provider !== "anthropic" &&
    /^https?:\/\/(localhost|127(?:\.\d+){3}|0\.0\.0\.0|10(?:\.\d+){3}|192\.168(?:\.\d+){2}|[a-z0-9.-]+\.local)(:\d+)?(?:\/|$)/i.test(s.baseUrl)
  );
}

/** 统一 LLM 入口：demo / openai 兼容 / anthropic */
export async function chat(
  messages: ChatMsg[],
  opts: { tools?: ToolSpec[]; temperature?: number; maxTokens?: number } = {}
): Promise<LlmResult> {
  const s = getSettings();
  if (s.provider === "demo" || (!s.apiKey && needsKey(s))) return demoChat(messages, opts.tools);
  if (s.provider === "anthropic") return anthropicChat(messages, opts);
  return openaiChat(messages, opts);
}

export function isConfigured(): boolean {
  const s = getSettings();
  return s.provider !== "demo" && (!!s.apiKey || !needsKey(s));
}

// ---------- 流式入口 ----------

/** 流式失败时退回缓冲请求，把完整文本一次性推给 onDelta，保证前端体验一致 */
async function bufferedFallback(
  fn: () => Promise<LlmResult>,
  onDelta?: (c: string) => void
): Promise<LlmResult> {
  const res = await fn();
  if (res.content && onDelta) onDelta(res.content);
  return res;
}

interface SseToolAcc {
  id?: string;
  name: string;
  args: string;
}

/** 逐行解析 SSE data: 载荷；返回 null 表示该行不是 JSON 事件 */
export function sseLines(buf: string): { rest: string; events: unknown[] } {
  const events: unknown[] = [];
  let rest = buf;
  let nl: number;
  while ((nl = rest.indexOf("\n")) >= 0) {
    const line = rest.slice(0, nl).trim();
    rest = rest.slice(nl + 1);
    if (!line.startsWith("data:")) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === "[DONE]") continue;
    try {
      events.push(JSON.parse(payload));
    } catch {
      /* 半行/坏行跳过 */
    }
  }
  return { rest, events };
}

async function readSse(r: Response, onEvent: (ev: Record<string, unknown>) => void): Promise<void> {
  const reader = (r.body as ReadableStream<Uint8Array>).getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const { rest, events } = sseLines(buf);
    buf = rest;
    for (const ev of events) onEvent(ev as Record<string, unknown>);
  }
}

/**
 * 统一流式入口：文本块经 onDelta 实时推送，返回值与 chat() 同构（全文 + 工具调用）。
 * demo / OpenAI 兼容 / Anthropic 三路都支持；流式通道异常时自动降级为缓冲请求。
 */
export async function chatStream(
  messages: ChatMsg[],
  opts: { tools?: ToolSpec[]; temperature?: number; maxTokens?: number } = {},
  onDelta?: (chunk: string) => void
): Promise<LlmResult> {
  const s = getSettings();
  if (s.provider === "demo" || (!s.apiKey && needsKey(s))) return demoStream(messages, opts.tools, onDelta);
  if (s.provider === "anthropic") return anthropicStream(messages, opts, onDelta);
  return openaiStream(messages, opts, onDelta);
}

async function demoStream(
  messages: ChatMsg[],
  tools: ToolSpec[] | undefined,
  onDelta?: (chunk: string) => void
): Promise<LlmResult> {
  const res = await demoChat(messages, tools);
  if (res.content && onDelta) {
    // 模拟逐块流出，前端体验与真实模型一致
    const step = Math.max(2, Math.ceil(res.content.length / 50));
    for (let i = 0; i < res.content.length; i += step) {
      onDelta(res.content.slice(i, i + step));
      await new Promise((r) => setTimeout(r, 15));
    }
  }
  return res;
}

interface OaiSseEvent {
  choices?: {
    delta?: {
      content?: string;
      tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[];
    };
  }[];
}

async function openaiStream(
  messages: ChatMsg[],
  opts: { tools?: ToolSpec[]; temperature?: number },
  onDelta?: (chunk: string) => void
): Promise<LlmResult> {
  const s = getSettings();
  const fallback = () => bufferedFallback(() => openaiChat(messages, opts), onDelta);
  let r: Response;
  try {
    r = await fetch(s.baseUrl.replace(/\/$/, "") + "/chat/completions", {
      method: "POST",
      headers: { ...openaiHeaders(s), Accept: "text/event-stream" },
      body: JSON.stringify(openaiBody(messages, opts, true)),
      signal: AbortSignal.timeout(180_000),
    });
  } catch {
    return fallback();
  }
  if (!r.ok || !r.body) return fallback();
  let full = "";
  const tcs: SseToolAcc[] = [];
  await readSse(r, (ev) => {
    const d = (ev as OaiSseEvent).choices?.[0]?.delta;
    if (!d) return;
    if (d.content) {
      full += d.content;
      onDelta?.(d.content);
    }
    for (const tc of d.tool_calls || []) {
      const i = tc.index ?? 0;
      tcs[i] = tcs[i] || { name: "", args: "" };
      if (tc.id) tcs[i].id = tc.id;
      if (tc.function?.name) tcs[i].name += tc.function.name;
      if (tc.function?.arguments) tcs[i].args += tc.function.arguments;
    }
  });
  const tc = tcs.find((t) => t?.name);
  if (!full && !tc) return fallback();
  return {
    content: full,
    toolCall: tc?.name
      ? {
          id: tc.id || "call_" + Math.random().toString(36).slice(2, 9),
          name: tc.name,
          args: safeJson(tc.args || "{}"),
        }
      : undefined,
  };
}

interface AnthSseEvent {
  type?: string;
  index?: number;
  delta?: { type?: string; text?: string; partial_json?: string };
  content_block?: { type?: string; id?: string; name?: string };
}

async function anthropicStream(
  messages: ChatMsg[],
  opts: { tools?: ToolSpec[]; maxTokens?: number },
  onDelta?: (chunk: string) => void
): Promise<LlmResult> {
  const s = getSettings();
  const fallback = () => bufferedFallback(() => anthropicChat(messages, opts), onDelta);
  let r: Response;
  try {
    r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": s.apiKey,
        "anthropic-version": "2023-06-01",
        Accept: "text/event-stream",
      },
      body: JSON.stringify(anthropicBody(messages, opts, true)),
      signal: AbortSignal.timeout(180_000),
    });
  } catch {
    return fallback();
  }
  if (!r.ok || !r.body) return fallback();
  let full = "";
  const tcs: SseToolAcc[] = [];
  await readSse(r, (ev) => {
    const e = ev as AnthSseEvent;
    if (e.type === "content_block_start" && e.content_block?.type === "tool_use") {
      const i = e.index ?? tcs.length;
      tcs[i] = { id: e.content_block.id, name: e.content_block.name || "", args: "" };
    } else if (e.type === "content_block_delta" && e.delta) {
      if (e.delta.type === "text_delta" && e.delta.text) {
        full += e.delta.text;
        onDelta?.(e.delta.text);
      } else if (e.delta.type === "input_json_delta" && e.delta.partial_json) {
        const i = e.index ?? tcs.length - 1;
        if (tcs[i]) tcs[i].args += e.delta.partial_json;
      }
    }
  });
  const tc = tcs.find((t) => t?.name);
  if (!full && !tc) return fallback();
  return {
    content: full,
    toolCall: tc?.name ? { id: tc.id || "", name: tc.name, args: safeJson(tc.args || "{}") } : undefined,
  };
}

// ---------- OpenAI 兼容 ----------
function openaiBody(
  messages: ChatMsg[],
  opts: { tools?: ToolSpec[]; temperature?: number },
  stream = false
): Record<string, unknown> {
  const s = getSettings();
  const body: Record<string, unknown> = {
    model: s.model,
    temperature: opts.temperature ?? 0.6,
    messages: messages.map((m) => {
      if (m.role === "tool") return { role: "tool", tool_call_id: m.name, content: m.content };
      if (m.tool_call)
        return {
          role: "assistant",
          content: m.content || null,
          tool_calls: [
            {
              id: m.tool_call.id,
              type: "function",
              function: { name: m.tool_call.name, arguments: JSON.stringify(m.tool_call.args) },
            },
          ],
        };
      return { role: m.role, content: m.content };
    }),
  };
  if (opts.tools?.length) {
    body.tools = opts.tools.map((t) => ({
      type: "function",
      function: { name: t.name, description: t.description, parameters: t.parameters },
    }));
    body.tool_choice = "auto";
  }
  if (stream) body.stream = true;
  return body;
}

function openaiHeaders(s: { apiKey: string }): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (s.apiKey) headers.Authorization = `Bearer ${s.apiKey}`;
  return headers;
}

async function openaiChat(
  messages: ChatMsg[],
  opts: { tools?: ToolSpec[]; temperature?: number }
): Promise<LlmResult> {
  const s = getSettings();
  const r = await fetch(s.baseUrl.replace(/\/$/, "") + "/chat/completions", {
    method: "POST",
    headers: openaiHeaders(s),
    body: JSON.stringify(openaiBody(messages, opts)),
    signal: AbortSignal.timeout(120_000),
  });
  if (!r.ok) throw new Error(`LLM 请求失败 (HTTP ${r.status}): ${(await r.text()).slice(0, 200)}`);
  const data = await r.json();
  const msg = data.choices?.[0]?.message;
  if (!msg) throw new Error("LLM 返回为空");
  const tc = msg.tool_calls?.[0];
  return {
    content: msg.content || "",
    toolCall: tc ? { id: tc.id, name: tc.function.name, args: safeJson(tc.function.arguments) } : undefined,
  };
}

// ---------- Anthropic ----------
function anthropicBody(
  messages: ChatMsg[],
  opts: { tools?: ToolSpec[]; maxTokens?: number },
  stream = false
): Record<string, unknown> {
  const s = getSettings();
  const system = messages
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n");
  const conv = messages
    .filter((m) => m.role !== "system")
    .map((m) => {
      if (m.role === "tool")
        return { role: "user", content: [{ type: "tool_result", tool_use_id: m.name, content: m.content }] };
      if (m.tool_call)
        return {
          role: "assistant",
          content: [
            ...(m.content ? [{ type: "text", text: m.content }] : []),
            { type: "tool_use", id: m.tool_call.id, name: m.tool_call.name, input: m.tool_call.args },
          ],
        };
      return { role: m.role, content: m.content };
    });
  const body: Record<string, unknown> = {
    model: s.model,
    max_tokens: opts.maxTokens ?? 2048,
    temperature: 0.6,
    messages: conv,
  };
  if (system) body.system = system;
  if (opts.tools?.length) {
    body.tools = opts.tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.parameters,
    }));
  }
  if (stream) body.stream = true;
  return body;
}

async function anthropicChat(
  messages: ChatMsg[],
  opts: { tools?: ToolSpec[]; maxTokens?: number }
): Promise<LlmResult> {
  const s = getSettings();
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": s.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify(anthropicBody(messages, opts)),
    signal: AbortSignal.timeout(120_000),
  });
  if (!r.ok) throw new Error(`Anthropic 请求失败 (HTTP ${r.status}): ${(await r.text()).slice(0, 200)}`);
  const data = await r.json();
  const blocks: {
    type: string;
    text?: string;
    id?: string;
    name?: string;
    input?: Record<string, unknown>;
  }[] = data.content || [];
  const text = blocks
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("");
  const tu = blocks.find((b) => b.type === "tool_use");
  return {
    content: text,
    toolCall: tu ? { id: tu.id!, name: tu.name!, args: tu.input || {} } : undefined,
  };
}

function safeJson(s: string): Record<string, unknown> {
  try {
    return JSON.parse(s);
  } catch {
    return {};
  }
}

/** 从文本中提取第一个 JSON 对象/数组（容忍 markdown 围栏） */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1] : text;
  const start = Math.min(...[candidate.indexOf("{"), candidate.indexOf("[")].filter((i) => i >= 0));
  if (!Number.isFinite(start) || start < 0) throw new Error("未找到 JSON");
  const stack: string[] = [];
  for (let i = start; i < candidate.length; i++) {
    const c = candidate[i];
    if (c === "{" || c === "[") stack.push(c);
    else if (c === "}" || c === "]") {
      stack.pop();
      if (!stack.length) return JSON.parse(candidate.slice(start, i + 1));
    }
  }
  throw new Error("JSON 不完整");
}

// ---------- Demo 模式（无 API key 也可完整体验） ----------
// 意图路由与解析全部走 demo-brain 纯函数（有单测锁行为）；命不中就追问，绝不给错答案。
async function demoChat(messages: ChatMsg[], tools?: ToolSpec[]): Promise<LlmResult> {
  const last = messages[messages.length - 1];
  const tc = (id: string, name: string, args: Record<string, unknown>): LlmResult => ({
    content: "",
    toolCall: { id, name, args },
  });
  // 上一轮是 tool 结果 → 基于工具真实数据编排总结
  if (last?.role === "tool") {
    const tn = messages[messages.length - 2]?.tool_call?.name;
    if (tn === "remember")
      return { content: "好的，我记住了 ✨ 这条已写入记忆笔记，今晚做梦时我会把它沉淀进你的偏好画像。" };
    if (tn === "museum_profile") return { content: composeMuseumSummary(last.content) };
    if (tn === "generate_itinerary") {
      // 用 plan_id 取回真实行程逐日编排（动态 import 避免 llm↔planner 顶层循环）
      const pm = last.content.match(/plan_id=(\S+?)。/);
      if (pm) {
        const { getPlan } = await import("./planner");
        const p = getPlan(pm[1]);
        if (p) return { content: composePlanSummary(p.itinerary) };
      }
      return { content: DEMO_TOOL_SUMMARY };
    }
    if (tn === "show_photos")
      return { content: "照片卡片在上面 📷 点开可以看大图。配置大模型后，我能结合照片逐张讲细节。" };
    if (tn === "query_transport") {
      const cm = last.content.match(/共 (\d+) 趟/);
      return {
        content:
          (cm ? `查到 ${cm[1]} 趟实时车次 🚄\n` : "") +
          "卡片里有时刻与各席别余票。告诉我时间或预算偏好，我帮你挑最合适的车次。\n（余票票价实时变动，以 12306 官网为准）",
      };
    }
    if (tn === "search_knowledge") {
      const composed = composeKbAnswer(last.content);
      if (composed)
        return {
          content: composed + "\n\n（以上来自我的知识库。配置大模型后，我可以讲得更深、答得更自由。）",
        };
      // 知识库未命中：诚实兜底，不再套「已经为你安排好啦」这类与事实不符的话
      const uq = [...messages].reverse().find((m) => m.role === "user")?.content || "";
      return {
        content:
          `关于「${uq.slice(0, 30)}」，我的知识库还没覆盖到 🦋\n` +
          `演示模式主要覆盖：行程编排、六大博物馆深读、12306 实时车次、城市照片。\n` +
          `换个角度问我试试；配置大模型后，我就能自由回答任何问题。`,
      };
    }
    return { content: DEMO_TOOL_SUMMARY };
  }
  const q = String(last?.content || "");
  const has = (name: string) => tools?.some((t) => t.name === name);

  // 1) 城际交通：解析出两城就打真实 12306；解析不出追问，不猜默认城市
  if (has("query_transport") && hasTransportIntent(q)) {
    const tp = parseTransport(q);
    if (tp)
      return tc("demo_tc_t", "query_transport", {
        from: tp.from,
        to: tp.to,
        mode: tp.mode,
        ...(tp.date ? { date: tp.date } : {}),
      });
    return { content: "告诉我出发地和目的地（比如「武汉到长沙」），我就能查实时车次 🚄" };
  }
  // 2) 照片意图：演示模式同样直连真实图搜
  if (has("show_photos") && hasPhotoIntent(q)) {
    const subject = findPhotoSubject(
      q,
      messages.slice(0, -1).filter((m) => m.role !== "system") as { role: string; content: string }[]
    );
    if (subject) return tc("demo_tc_p", "show_photos", { query: subject, title: `${subject} 实拍` });
    return { content: "想看哪座城或哪个景点的照片？告诉我名字就行 📷" };
  }
  // 3) 行程：识别出城市才编排（全 gazetteer 城市皆可），识别不出追问——不再默认北京
  if (has("generate_itinerary") && hasPlanIntent(q)) {
    const cities = detectCities(q);
    const days = parseTripDays(q) ?? 2;
    if (!cities.length)
      return { content: "想去哪座城？告诉我城市名和天数（比如「西安 3 天」），我马上编排 🦋" };
    return tc("demo_tc_1", "generate_itinerary", { city: cities[0], days, notes: q });
  }
  // 4) 博物馆：命中六馆才出卡；提到博物馆但不在六馆 → 走知识库，绝不给错馆
  if (/博物馆|博物院|文物|展品|展览|museum/i.test(q)) {
    const slug = matchMuseumSlug(q);
    if (slug && has("museum_profile")) return tc("demo_tc_2", "museum_profile", { slug });
  }
  // 5) 记忆沉淀
  if (has("remember") && /记住|喜欢|讨厌|不吃|预算/.test(q))
    return tc("demo_tc_3", "remember", { content: q.slice(0, 100) });
  // 6) 联网检索到了未覆盖城市的资料（chat 路由注入）→ 基于检索结果回答。
  //    排在行程/博物馆/记忆之后：明确意图优先走工具，检索摘要只是兜底
  const webSys = messages.find((m) => m.role === "system" && m.content.includes("【联网检索】"));
  if (webSys && !hasPlanIntent(q)) {
    const block = webSys.content.split("【联网检索】")[1] || "";
    const cityLine = block.split("\n")[0]?.trim() || "";
    const items = block
      .split("\n")
      .filter((l) => l.startsWith("- "))
      .slice(0, 5)
      .map((l) => l.slice(2));
    return {
      content:
        `关于${cityLine}，我刚联网检索了一圈，资料已经并入我的知识库 🦋\n\n` +
        items.map((s, i) => `${i + 1}. ${s}`).join("\n") +
        `\n\n想让我基于这些排一份行程吗？告诉我天数就好。（演示模式基于检索摘要；配置大模型后可深度定制）`,
    };
  }
  // 7) 自我认知/做梦机制 → 直接回答
  if (isSelfQuestion(q)) return { content: demoReply(q) };
  if (/梦|dream|进化/.test(q)) return { content: demoReply(q) };
  if (/记忆|memory/.test(q)) return { content: demoReply(q) };
  // 8) 其余先查知识库（演示模式也真查库，编排出要点而非套话）
  if (has("search_knowledge") && q.trim().length >= 2)
    return tc("demo_tc_k", "search_knowledge", { query: q });
  return { content: demoReply(q) };
}

const DEMO_TOOL_SUMMARY =
  "已经为你安排好啦 ✨ 上方卡片可以点开细看，想调整节奏或换风格，直接说一声就行——我会越用越懂你。";

function demoReply(q: string): string {
  if (/梦|dream|进化|学习/.test(q))
    return "我每晚都会『做梦』：回放当天的对话与记忆，纠错、合并、提炼新的洞察，让明天的我更好一点。去「梦境日志」看看吧 🌙";
  if (/记忆|memory|记得/.test(q))
    return "我的记忆分四层：会话记录 → 笔记 → 知识库 wiki → 启动上下文。你可以在「记忆」页面查看它们如何被我整理。";
  if (q.length > 0)
    return `我是迷蝶 🦋 一个会做梦的文旅伙伴。你可以：\n\n· 说「帮我规划一个北京 3 天的行程」\n· 问「湖南博物院有什么看点」\n· 聊任何关于博物馆、非遗、城市漫游的话题\n\n（当前为演示模式，配置 API 后我将用大模型为你深度定制）`;
  return "我在 🦋";
}
