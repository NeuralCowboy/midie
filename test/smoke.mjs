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

const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  | " + detail : ""}`);
}

// 1. 行程规划：西安 2 天
{
  const { status, data } = await post("/api/chat", { message: "帮我规划一个西安 2 天的行程" });
  const card = data.cards?.[0];
  check("行程规划返回卡片", status === 200 && card?.type === "itinerary", `title=${card?.itinerary?.title}`);
  check("天数正确(2天)", card?.itinerary?.days === 2, `days=${card?.itinerary?.days}`);
  check("卡片含反馈结构", card?.itinerary?.dayPlans?.[0]?.items?.[0]?.title != null);
  globalThis.sid = data.session_id;
}

// 2. 博物馆深度内容：湖南博物院
{
  const { status, data } = await post("/api/chat", { message: "湖南博物院有什么看点？" });
  const card = data.cards?.[0];
  check("博物馆卡片", status === 200 && card?.type === "museum", `museum=${card?.museum?.name}`);
  check("含文物故事", (card?.museum?.relics?.length || 0) >= 2, `relics=${card?.museum?.relics?.length}`);
}

// 3. 记忆沉淀：remember 工具
{
  const { status, data } = await post("/api/chat", { message: "记住我不吃辣，预算中等" });
  check("记忆沉淀", status === 200 && data.cards?.[0]?.type === "memory_saved", `reply=${data.reply?.slice(0, 30)}`);
}

// 4. 会话持久化
{
  const { data } = await get("/api/sessions");
  check("会话列表", Array.isArray(data.sessions) && data.sessions.length >= 2, `count=${data.sessions?.length}`);
  const { data: d2 } = await get("/api/sessions/" + globalThis.sid);
  check("历史消息含卡片", d2.messages?.some((m) => m.cards?.length), `msgs=${d2.messages?.length}`);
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
  check("四层记忆有数据", data.notes?.length && data.wiki?.length && data.context?.length,
    `notes=${data.notes?.length} wiki=${data.wiki?.length} context=${data.context?.length}`);
  check("偏好画像已更新", Array.isArray(data.taste?.liked_items) && data.taste.liked_items.includes("秦始皇帝陵博物院"),
    `liked=${JSON.stringify(data.taste?.liked_items)}`);
}

// 8. 设置接口
{
  const { data } = await get("/api/settings");
  check("设置读取", data.provider === "demo" && data.hasKey === false);
}

const pass = results.filter((r) => r.ok).length;
console.log(`\n${pass}/${results.length} 通过`);
process.exit(pass === results.length ? 0 : 1);
