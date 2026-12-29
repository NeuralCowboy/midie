"use client";
import { useEffect, useState } from "react";
import type { Journey } from "@/agent/check";
import type { load, preview } from "@/agent/store";
import type { WebResult } from "@/lib/web";
import "./trips.css";
type Data = ReturnType<typeof load>;
async function request(body?: object, id = "") {
  const res = await fetch(
    "/api/trips?id=" + encodeURIComponent(id),
    body
      ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }
      : { cache: "no-store" }
  );
  const x = await res.json();
  if (!res.ok) throw Error(x.error || "无法连接");
  return x;
}
export default function Trips() {
  const [row, set] = useState<Data>(),
    [p, edit] = useState<Journey>(),
    [trial, show] = useState<ReturnType<typeof preview>>(),
    [error, msg] = useState(""),
    [busy, wait] = useState(false),
    [list, items] = useState<{ plans: { id: string; title: string }[]; jobs: { id: string }[] }>(),
    [links, results] = useState<WebResult[]>(),
    [restore, back] = useState<number>();
  function open(x: Data) {
    set(x);
    edit(structuredClone(x.plan));
    show(undefined);
    back(undefined);
    window.history.replaceState(null, "", "/trips?id=" + encodeURIComponent(x.id));
  }
  useEffect(() => {
    const id = new URLSearchParams(location.search).get("id") || "";
    request(undefined, id)
      .then((x) => (id ? open(x) : items(x)))
      .catch((e) => msg(e.message));
  }, []);
  async function run(action: string, more: object = {}) {
    wait(true);
    msg("");
    try {
      const x = await request({ action, id: row?.id, v: row?.version, plan: p, restore, ...more });
      if (action === "preview") {
        show(x);
        back((more as { restore?: number }).restore);
      } else if (action === "search") results(x.results);
      else open(x);
    } catch (e) {
      msg(String(e));
    } finally {
      wait(false);
    }
  }
  const report = trial?.audit || row?.audit;
  const dirty = JSON.stringify(p) !== JSON.stringify(row?.plan);
  const delta: string[] = [];
  if (trial && row)
    trial.plan.dayPlans.forEach((d, i) =>
      d.items.forEach((a, j) => {
        const b = row.plan.dayPlans[i].items[j];
        if (JSON.stringify(a) !== JSON.stringify(b))
          delta.push(
            "D" +
              d.day +
              " " +
              b.time +
              " " +
              b.title +
              " → " +
              a.time +
              " " +
              a.title +
              (a.locked ? " · 已锁定" : "") +
              " · " +
              (a.fee ?? "待核价")
          );
      })
    );
  return (
    <div className="tripscroll">
      <section className="tripdesk">
        <a href="/trips">迷蝶　/　我的旅行</a>
        <h1>{p?.title || "旅行工作台"}</h1>
        {error && <aside role="alert">{error}</aside>}
        <fieldset disabled={busy}>
          {!p && list && (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  run("create", Object.fromEntries(new FormData(e.currentTarget)));
                }}
              >
                <label>
                  目的地
                  <input name="city" required placeholder="例如 西安" />
                </label>
                <label>
                  天数
                  <input name="days" type="number" min="1" max="7" defaultValue="3" required />
                </label>
                <label>
                  旅行要求
                  <input name="notes" placeholder="同行人、兴趣、返程…" />
                </label>
                <label>
                  <input type="checkbox" name="deep" /> 多角色复核（配置模型后额外调用 3 次）
                </label>
                <button className="primary">创建行程</button>
              </form>
              {list.jobs.map((j) => (
                <button key={j.id} onClick={() => run("resume", { id: j.id })}>
                  继续未完成的任务 {j.id}
                </button>
              ))}
              <h2>历史行程</h2>
              {list.plans.map((a) => (
                <a className="triplink" key={a.id} href={"/trips?id=" + a.id}>
                  {a.title}　↗
                </a>
              ))}
            </>
          )}
          {p && row && report && (
            <>
              <p>
                版本 {row.version}　·　{p.days} 天　{dirty ? "有未保存的调整" : ""}
              </p>
              <p>{p.summary}</p>
              {p.earliest && <p>每日最早出发 {p.earliest}</p>}
              <small>
                {row.nodes.map((n) => String(n.node)).join("　/　")}　{row.requirements.notes}
              </small>
              <article>
                <h2>旅行约束</h2>
                <p>人民币全程总额。请将餐饮、住宿、交通等合并计入活动费用。时间按当地时间填写。</p>
                <div className="tripfields">
                  {(["start", "limit", "deadline", "station", "buffer", "earliest"] as const).map((k, i) => (
                    <label key={k}>
                      {
                        [
                          "出发日期",
                          "总预算（元）",
                          "最后一天到站",
                          "末段交通（分）",
                          "换场缓冲（分）",
                          "每日最早出发",
                        ][i]
                      }
                      <input
                        type={
                          k === "start" ? "date" : k === "deadline" || k === "earliest" ? "time" : "number"
                        }
                        min={0}
                        value={p[k] ?? ""}
                        onChange={(e) => {
                          edit({
                            ...p,
                            [k]: !e.target.value
                              ? undefined
                              : k === "start" || k === "deadline" || k === "earliest"
                                ? e.target.value
                                : Number(e.target.value),
                          });
                          show(undefined);
                          back(undefined);
                        }}
                      />
                    </label>
                  ))}
                </div>
              </article>
              {p.dayPlans.map((d, i) => (
                <article key={i}>
                  <h2>
                    第 {i + 1} 天　{d.theme}
                  </h2>
                  {d.items.map((a, j) => {
                    const change = (patch: object) => {
                      Object.assign(a, patch);
                      edit({ ...p });
                      show(undefined);
                      back(undefined);
                    };
                    return (
                      <details key={j}>
                        <summary>
                          {a.time}　{a.title}　{a.locked ? "已锁定" : a.duration}
                        </summary>
                        <p>{a.tip}</p>
                        {!a.locked &&
                          row.alternatives
                            .filter(
                              (s) =>
                                !p.dayPlans.some((day) => day.items.some((item) => item.title === s.name))
                            )
                            .map((s) => (
                              <button
                                key={s.name}
                                onClick={() =>
                                  change({
                                    title: s.name,
                                    tip: s.note,
                                    type: s.type,
                                    museum_slug: s.museum_slug,
                                    duration: s.type === "museum" ? "3 小时" : "2 小时",
                                    source: undefined,
                                    opens: undefined,
                                    closes: undefined,
                                    travel: undefined,
                                    fee: undefined,
                                  })
                                }
                              >
                                换为 {s.name}
                              </button>
                            ))}
                        <label>
                          <input
                            type="checkbox"
                            checked={!!a.locked}
                            onChange={(e) => change({ locked: e.target.checked })}
                          />{" "}
                          锁定此项，解锁后先保存再修改
                        </label>
                        <div className="tripfields">
                          {(
                            [
                              "title",
                              "time",
                              "duration",
                              "travel",
                              "fee",
                              "opens",
                              "closes",
                              "source",
                            ] as const
                          ).map((k, n) => (
                            <label key={k}>
                              {
                                [
                                  "地点",
                                  "开始",
                                  "停留（如 90 分钟）",
                                  "前段交通（分）",
                                  "总费用（元）",
                                  "开放",
                                  "关闭",
                                  "手动核实来源及适用日期",
                                ][n]
                              }
                              <input
                                disabled={a.locked}
                                value={a[k] ?? ""}
                                type={
                                  ["opens", "closes", "time"].includes(k)
                                    ? "time"
                                    : ["travel", "fee"].includes(k)
                                      ? "number"
                                      : "text"
                                }
                                min={0}
                                onChange={(e) =>
                                  change({
                                    [k]: !e.target.value
                                      ? undefined
                                      : ["travel", "fee"].includes(k)
                                        ? Number(e.target.value)
                                        : e.target.value,
                                    ...(k === "title"
                                      ? {
                                          tip: "已替换，请核实地点与前后路程",
                                          museum_slug: undefined,
                                          source: undefined,
                                          opens: undefined,
                                          closes: undefined,
                                          travel: undefined,
                                          fee: undefined,
                                        }
                                      : {}),
                                  })
                                }
                              />
                            </label>
                          ))}
                        </div>
                        <button
                          onClick={() => run("search", { q: p.city + " " + a.title + " 开放时间 预约 官方" })}
                        >
                          联网查证开放信息
                        </button>
                      </details>
                    );
                  })}
                </article>
              ))}
              {links && (
                <article>
                  <h2>搜索线索 · 请核对原站和日期</h2>
                  {!links.length && "未找到结果，请手动核实。"}
                  {links.map((l, i) => (
                    <a className="triplink" key={i} href={l.url} target="_blank" rel="noreferrer">
                      {l.title}
                    </a>
                  ))}
                </article>
              )}
              <article>
                <h2>
                  {trial ? "预览" : dirty ? "上次保存" : "当前版本"} · 已知费用 ¥{report.cost}
                </h2>
                {report.errors.map((s, i) => (
                  <aside key={i}>{s}</aside>
                ))}
                <details>
                  <summary>{report.unknown.length} 条待核实</summary>
                  {report.unknown.map((s, i) => (
                    <p key={i}>{s}</p>
                  ))}
                </details>
                <p>仅核算已填数据。来源由你确认，不能自动保证实时开放、余票或路况。保存草稿不代表可出行。</p>
                {trial && (
                  <>
                    <h2>{restore !== undefined ? "恢复版本 " + restore : "调整预览"}</h2>
                    {trial.trials.map((x, i) => (
                      <p key={i}>
                        {i === trial.best ? "✓ " : ""}
                        {x.name} · {x.errors.length} 处冲突
                      </p>
                    ))}
                    {delta.map((s, i) => (
                      <p key={i}>{s}</p>
                    ))}
                    <button className="primary" onClick={() => run("save")}>
                      确认保存为新版本
                    </button>
                  </>
                )}
              </article>
              <article>
                <h2>版本与经验</h2>
                <button disabled={dirty} onClick={() => run("preview", { restore: 0 })}>
                  查看初版
                </button>
                {row.past.map((x) => (
                  <button
                    key={String(x.v)}
                    disabled={dirty}
                    onClick={() => run("preview", { restore: Number(x.v) })}
                  >
                    恢复 V{String(x.v)}
                  </button>
                ))}
                <p>复盘会提取消除到站冲突的倒排经验。通过回放并经你启用后，在这个本地工作区优先尝试。</p>
                <button disabled={dirty} onClick={() => run("reflect")}>
                  复盘已保存行程
                </button>
                {row.skills.map((s) => (
                  <button
                    key={String(s.v)}
                    disabled={dirty}
                    onClick={() => run(s.state === "active" ? "disable" : "enable", { v: Number(s.v) })}
                  >
                    V{String(s.v)} 返程倒排 · {s.state === "active" ? "停用" : "回放并启用"}
                  </button>
                ))}
              </article>
              <footer>
                {error || (busy ? "处理中…" : "锁定项保持不动")}{" "}
                <button className="primary" onClick={() => run("preview", { restore: undefined })}>
                  检查并试排行程
                </button>
              </footer>
            </>
          )}
        </fieldset>
        {busy && !p && "正在生成行程…"}
      </section>
    </div>
  );
}
