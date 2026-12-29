/* 迷蝶端到端冒烟测试 */
const BASE = "http://localhost:3300";

async function post(path, body) {
  const r = await fetch(BASE + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: r.status, data: await r.json() };
}
async function get(path) {
  const r = await fetch(BASE + path);
  return { status: r.status, data: await r.json() };
}

/** /api/chat 是 SSE 流：消费到 done 事件，返回与旧 JSON 接口同构的 { status, data } */
async function chatPost(body) {
  const r = await fetch(BASE + "/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let deltas = 0;
  let data = null;
  let errMsg = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith("data:")) continue;
      let ev;
      try {
        ev = JSON.parse(line.slice(5).trim());
      } catch {
        continue;
      }
      if (ev.t === "delta") deltas++;
      else if (ev.t === "done") data = { session_id: ev.session_id, reply: ev.reply, cards: ev.cards || [] };
      else if (ev.t === "error") errMsg = String(ev.message || "服务异常");
    }
  }
  if (!data) data = { error: errMsg || "无 done 事件" };
  return { status: r.status, data, deltas };
}

const results = [];
function check(name, ok, detail = "", soft = false) {
  results.push({ name, ok, soft, detail });
  const tag = soft && !ok ? "SOFT-FAIL" : ok ? "PASS" : "FAIL";
  console.log(`${tag}  ${name}${detail ? "  | " + detail : ""}`);
}

/**
 * GitHub Actions 日志需要登录才能看，失败时把挂掉的检查项
 * 同步成 annotation，运行页上直接可见，方便定位。
 */
function annotateFailure(lines) {
  if (!process.env.GITHUB_ACTIONS) return;
  const msg = lines
    .join("\n")
    .slice(-3000)
    .replaceAll("%", "%25")
    .replaceAll("\r", "%0D")
    .replaceAll("\n", "%0A");
  console.log(`::error title=Smoke tests failed::${msg}`);
}

process.on("unhandledRejection", (err) => {
  const done = results.map((r) => `${r.ok ? "PASS" : r.soft ? "SOFT-FAIL" : "FAIL"}  ${r.name}${r.detail ? "  | " + r.detail : ""}`);
  annotateFailure([...done, `未捕获异常: ${err?.stack || err}`]);
  console.error(err);
  process.exit(1);
});

// 0. 健康检查
{
  const { status, data } = await get("/api/health");
  check("健康接口", status === 200 && data.ok === true && data.db === true, `uptime=${data.uptime_s}s`);
}

// 1. 行程规划：西安 2 天
{
  const { status, data, deltas } = await chatPost({ message: "帮我规划一个西安 2 天的行程" });
  const card = data.cards?.[0];
  check("行程规划返回卡片", status === 200 && card?.type === "itinerary", `title=${card?.itinerary?.title}`);
  check("天数正确(2天)", card?.itinerary?.days === 2, `days=${card?.itinerary?.days}`);
  check("卡片含反馈结构", card?.itinerary?.dayPlans?.[0]?.items?.[0]?.title != null);
  check("流式 delta 事件", deltas > 0, `deltas=${deltas}`);
  globalThis.sid = data.session_id;
}

// 2. 博物馆深度内容：湖南博物院
{
  const { status, data } = await chatPost({ message: "湖南博物院有什么看点？" });
  const card = data.cards?.[0];
  check("博物馆卡片", status === 200 && card?.type === "museum", `museum=${card?.museum?.name}`);
  check("含文物故事", (card?.museum?.relics?.length || 0) >= 2, `relics=${card?.museum?.relics?.length}`);
}

// 3. 记忆沉淀：remember 工具
{
  const { status, data } = await chatPost({ message: "记住我不吃辣，预算中等" });
  check(
    "记忆沉淀",
    status === 200 && data.cards?.[0]?.type === "memory_saved",
    `reply=${data.reply?.slice(0, 30)}`
  );
}

// 4. 会话持久化
{
  const { data } = await get("/api/sessions");
  check(
    "会话列表",
    Array.isArray(data.sessions) && data.sessions.length >= 2,
    `count=${data.sessions?.length}`
  );
  const { data: d2 } = await get("/api/sessions/" + globalThis.sid);
  check(
    "历史消息含卡片",
    d2.messages?.some((m) => m.cards?.length),
    `msgs=${d2.messages?.length}`
  );
}

// 5. 隐式信号 → taste
{
  const { status } = await post("/api/signal", {
    kind: "expand",
    item: "秦始皇帝陵博物院",
    city: "西安",
    type: "spot",
  });
  check("隐式信号接口", status === 200);
}

// 6. 做梦
{
  const { status, data } = await post("/api/dream", { run: true });
  check("做梦执行", status === 200 && data.report, `summary=${data.report?.summary?.slice(0, 40)}`);
  check("梦境洞察", (data.report?.insights?.length || 0) >= 1, `insights=${data.report?.insights?.length}`);
  check("梦境变更已应用", data.report?.applied === true);
  const { data: d2 } = await get("/api/dream");
  check("梦境日志可查", d2.dreams?.length >= 1 && d2.lastDreamAt != null);
}

// 7. 记忆页数据
{
  const { data } = await get("/api/memory");
  check(
    "四层记忆有数据",
    data.notes?.length && data.wiki?.length && data.context?.length,
    `notes=${data.notes?.length} wiki=${data.wiki?.length} context=${data.context?.length}`
  );
  check(
    "偏好画像已更新",
    Array.isArray(data.taste?.liked_items) && data.taste.liked_items.includes("秦始皇帝陵博物院"),
    `liked=${JSON.stringify(data.taste?.liked_items)}`
  );
}

// 8. 设置接口
{
  const { data } = await get("/api/settings");
  check(
    "设置读取",
    ["demo", "openai", "anthropic"].includes(data.provider) && typeof data.hasKey === "boolean",
    `provider=${data.provider}`
  );
  check("apiKey 不出现在响应", data.apiKey === undefined, `keys=${Object.keys(data).join(",")}`);
}

// 9. 纯文本输出（无 Markdown 污染）
{
  const { status, data } = await chatPost({ message: "苏州有什么好玩的？" });
  const rep = data.reply || "";
  const polluted =
    rep.includes("**") ||
    /(^|\n)\s*\|.*\|/m.test(rep) ||
    /(^|\n)#{1,4}\s/.test(rep) ||
    /(^|\n)\s*---+\s*$/.test(rep);
  check("回复无 Markdown 污染", status === 200 && !polluted, rep.slice(0, 40).replace(/\n/g, " "));
}

// 10. 实时车次（依赖 12306 公网可达 → 软断言）
{
  const { status, data } = await chatPost({ message: "武汉到长沙明天的高铁车次" });
  const card = data.cards?.find((c) => c.type === "trains");
  check(
    "车次卡片",
    status === 200 && (card?.trains?.length || 0) > 0,
    `trains=${card?.trains?.length}`,
    true
  );
  const priced = (card?.trains || []).filter((t) => t.prices?.length).length;
  check("车次含票价", priced > 0, `priced=${priced}/${card?.trains?.length}`, true);
}

// 11. 照片能力（依赖图床可达 → 软断言）
{
  const { status, data } = await chatPost({ message: "给我看看黄鹤楼的照片" });
  const card = data.cards?.find((c) => c.type === "photos");
  check(
    "照片卡片",
    status === 200 && (card?.photos?.length || 0) > 0,
    `photos=${card?.photos?.length}`,
    true
  );
}

// 12. 图谱吸收 Workflow（启发式路径，离线可用）
{
  const { status, data } = await post("/api/atlas/ingest", { text: "成都的杜甫草堂是诗圣故居，很值得一去" });
  check(
    "图谱手动吸收",
    status === 200 && Array.isArray(data.steps) && data.steps.length >= 2,
    `added=${data.added} engine=${data.engine}`
  );
  const { data: d2 } = await get("/api/atlas/workflow");
  check("Workflow 日志可查", Array.isArray(d2.runs) && d2.runs.length >= 1, `runs=${d2.runs?.length}`);
}

const hard = results.filter((r) => !r.soft);
const pass = hard.filter((r) => r.ok).length;
const softFail = results.filter((r) => r.soft && !r.ok).length;
console.log(
  `\n${pass}/${hard.length} 通过${softFail ? `（另有 ${softFail} 项软断言未过，多为网络依赖）` : ""}`
);
if (pass !== hard.length) {
  annotateFailure(
    results
      .filter((r) => !r.ok)
      .map((r) => `${r.soft ? "SOFT-FAIL" : "FAIL"}  ${r.name}${r.detail ? "  | " + r.detail : ""}`)
  );
}
process.exit(pass === hard.length ? 0 : 1);
