import { getSettings } from "./db";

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
    /^https?:\/\/(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|.*\.local)(:\d+)?/.test(s.baseUrl)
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
async function demoChat(messages: ChatMsg[], tools?: ToolSpec[]): Promise<LlmResult> {
  const last = messages[messages.length - 1];
  // 上一轮是 tool 结果 → 按工具类型生成总结性回复
  if (last?.role === "tool") {
    const tn = messages[messages.length - 2]?.tool_call?.name;
    if (tn === "remember")
      return { content: "好的，我记住了 ✨ 这条已写入记忆笔记，今晚做梦时我会把它沉淀进你的偏好画像。" };
    if (tn === "museum_profile")
      return {
        content:
          "上面是这座博物馆的深度卡片 ✨ 文物故事、推荐路线和实用提示都在里面。想把它排进行程，告诉我城市和天数就好。",
      };
    if (tn === "search_knowledge")
      return { content: "根据我的知识库：\n\n" + last.content.replace(/【|】/g, "").slice(0, 600) };
    if (tn === "show_photos")
      return { content: "照片卡片在上面 📷 配置大模型后，我可以结合照片为你详细讲解每一张的细节。" };
    if (tn === "query_transport")
      return {
        content: "车次卡片在上面 🚄 数据来自 12306 官网实时余票。挑好车次告诉我，我可以顺路把它排进行程。",
      };
    return { content: DEMO_TOOL_SUMMARY };
  }
  const q = (last?.content || "").toLowerCase();
  // 城际交通问题 → 优先走车次工具（demo 模式同样打真实 12306 接口）
  if (
    tools?.some((t) => t.name === "query_transport") &&
    /车次|高铁|火车|机票|航班|客运|汽车|怎么去|如何到|怎样到/.test(q)
  ) {
    const CITIES = [
      "北京",
      "上海",
      "广州",
      "武汉",
      "西安",
      "长沙",
      "苏州",
      "杭州",
      "成都",
      "重庆",
      "南京",
      "天津",
      "郑州",
    ];
    const found = CITIES.filter((c) => q.includes(c));
    return {
      content: "",
      toolCall: {
        id: "demo_tc_4",
        name: "query_transport",
        args: { from: found[0] || "北京", to: found[1] || "上海" },
      },
    };
  }
  // 联网检索到了新城市资料（chat 路由注入）→ 演示模式也基于检索结果回答
  const webSys = messages.find((m) => m.role === "system" && m.content.includes("【联网检索】"));
  if (webSys) {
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
  const has = (name: string) => tools?.some((t) => t.name === name);
  if (
    has("generate_itinerary") &&
    /规划|行程|旅行|旅游|玩|几天|[1-7一二三四五六七]\s*天|plan|trip|itinerary/i.test(q)
  ) {
    const city = /西安|xian/.test(q)
      ? "西安"
      : /苏州|suzhou/.test(q)
        ? "苏州"
        : /长沙|changsha/.test(q)
          ? "长沙"
          : /上海|shanghai/.test(q)
            ? "上海"
            : "北京";
    const CN_NUM: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7 };
    const dm = q.match(/([1-7一二三四五六七])\s*天/);
    const days = dm ? (CN_NUM[dm[1]] ?? Number(dm[1])) : 2;
    return {
      content: "",
      toolCall: { id: "demo_tc_1", name: "generate_itinerary", args: { city, days, interests: [] } },
    };
  }
  if (
    has("museum_profile") &&
    /博物馆|博物院|文物|展品|展览|museum|故宫|国博|陕历博|苏博|湘博|上博/i.test(q)
  ) {
    const slug = /故宫|gugong/.test(q)
      ? "gugong"
      : /国博|国家博物馆/.test(q)
        ? "guobo"
        : /陕历博|陕西历史/.test(q)
          ? "shanli"
          : /苏博|苏州博物馆/.test(q)
            ? "subo"
            : /湘博|湖南博物/.test(q)
              ? "xiangbo"
              : "shangbo";
    return { content: "", toolCall: { id: "demo_tc_2", name: "museum_profile", args: { slug } } };
  }
  if (has("remember") && /记住|喜欢|讨厌|不吃|预算/.test(q)) {
    return {
      content: "",
      toolCall: { id: "demo_tc_3", name: "remember", args: { content: last?.content.slice(0, 100) || "" } },
    };
  }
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
