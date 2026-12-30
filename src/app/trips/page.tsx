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
  const evo = row?.evolution;
  const steps = p?.dayPlans.flatMap((day) => day.items.map((item) => ({ day: day.day, item }))) || [];
  const current = steps[row?.history.done || 0];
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
              <article>
                <h2>
                  旅程执行 · {row.history.done} / {steps.length}
                </h2>
                <progress style={{ width: "100%" }} max={steps.length} value={row.history.done} />
                {current ? (
                  <p>
                    第 {current.day} 天 · {current.item.time}　{current.item.title}　预计{" "}
                    {current.item.duration}
                  </p>
                ) : (
                  <p>旅行已完成，可在下方复盘用时。</p>
                )}
                {dirty && <p>请先预览并保存本次修改，再继续执行。</p>}
                {row.history.state === "active" ? (
                  <>
                    <form
                      key={row.version}
                      onSubmit={(e) => {
                        e.preventDefault();
                        run("step", {
                          event: "finish",
                          value: Number(new FormData(e.currentTarget).get("actual")),
                        });
                      }}
                    >
                      <label>
                        实际停留分钟
                        <input name="actual" type="number" min="1" max="1440" required />
                      </label>
                      <button disabled={dirty} className="primary">
                        完成并继续
                      </button>
                    </form>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        run("step", {
                          event: "delay",
                          value: Number(new FormData(e.currentTarget).get("delay")),
                        });
                      }}
                    >
                      <label>
                        当前活动延误分钟
                        <input name="delay" defaultValue="30" type="number" min="1" required />
                      </label>
                      <button disabled={dirty || current?.item.locked}>延后并重排今天</button>
                    </form>
                    <button disabled={dirty} onClick={() => run("step", { event: "pause" })}>
                      暂停并保存进度
                    </button>
                  </>
                ) : (
                  current && (
                    <button
                      className="primary"
                      disabled={dirty}
                      onClick={() =>
                        run("step", { event: row.history.state === "ready" ? "start" : "continue" })
                      }
                    >
                      {row.history.state === "ready" ? "开始旅行" : "从断点继续"}
                    </button>
                  )
                )}
                <details>
                  <summary>执行记录 · {row.history.events.length}</summary>
                  {row.history.events.map((e) => (
                    <p key={e.v}>
                      V{e.v} ·{" "}
                      {
                        { start: "开始", pause: "暂停", continue: "继续", finish: "完成", delay: "延误" }[
                          e.event
                        ]
                      }{" "}
                      · {e.label} {e.detail}
                    </p>
                  ))}
                </details>
              </article>
              {evo && (
                <article>
                  <h2>自动进化 · 第 {evo.state.generation} 版</h2>
                  <h3>换场排程</h3>
                  <p>
                    保存含换场冲突的草稿时，对照前移、后移、均摊及其组合。优先消除冲突，再降低总移动分钟数与最大单项移动分钟数之和。每趟同类问题只计一次。
                  </p>
                  {row.strategies.map((x) => (
                    <p key={x.cue}>
                      {x.cue} · {x.active.join(" → ") || "基础排程"} · {x.candidate.join(" → ")} {x.decision}
                    </p>
                  ))}
                  <h3>停留用时</h3>
                  <p>
                    本趟规划 · {evo.used || "旧版行程未参与对照"}　{evo.decision}
                  </p>
                  <p>最近决策 · {evo.state.decision}</p>
                  <p>
                    参考最近 {evo.state.window}{" "}
                    趟记录。规划时同步试排，完成后比较总绝对误差。相同策略连续两趟优于基础和当前方案才采用，表现比基础差就退回。
                  </p>
                  {[...evo.state.active, ...evo.state.pending].map((r, i) => (
                    <p key={i}>
                      {i < evo.state.active.length ? "当前" : "观察中"} · {r.city || "跨城市"} ·{" "}
                      {
                        (
                          { museum: "博物馆", spot: "景点", food: "用餐", experience: "体验" } as Record<
                            string,
                            string
                          >
                        )[r.kind]
                      }{" "}
                      +{r.delta}
                      {r.mode === "minutes" ? " 分钟" : "%"}（最多增加原时长的一半且不超过一小时）
                    </p>
                  ))}
                  <button
                    disabled={dirty}
                    onClick={() =>
                      run("evolution", {
                        revision: evo.state.generation,
                        event: evo.state.paused ? "resume" : "pause",
                      })
                    }
                  >
                    {evo.state.paused ? "恢复自动进化" : "暂停自动进化"}
                  </button>
                  {!evo.state.paused && !!(evo.state.previous.length || evo.state.active.length) && (
                    <button
                      disabled={dirty}
                      onClick={() => run("evolution", { revision: evo.state.generation, event: "rollback" })}
                    >
                      切换到上一版用时策略
                    </button>
                  )}
                  {evo.recent.map((r) => (
                    <details key={r.seq}>
                      <summary>
                        第 {r.seq} 趟 · {r.decision}
                      </summary>
                      <p>用时预测总绝对误差（分钟，越低越好）</p>
                      {r.scores.map((t) => (
                        <div key={t.name}>
                          {t.name}　{t.loss}
                        </div>
                      ))}
                    </details>
                  ))}
                </article>
              )}
              <article>
                <h2>跨旅行学习 · 实际用时</h2>
                <p>手动启用的用时规则优先，已调整的活动不会再次加时。</p>
                <p>完成活动后记录误差。至少两次旅行有同类记录时，使用最后一趟检验之前学到的调整幅度。</p>
                {row.history.evidence.map((e) => (
                  <p key={String(e.kind)}>
                    {String(e.kind)} · {Number(e.trips)} 趟旅行 · {Number(e.n)} 次观察
                  </p>
                ))}
                <button disabled={dirty} onClick={() => run("reflect")}>
                  从执行记录复盘
                </button>
                {row.history.lessons.map((l) => (
                  <div key={l.kind + l.revision}>
                    <p>
                      {l.kind} · 第 {l.revision} 条样本 · 建议增加 {l.extra} 分钟。最近一趟 {l.count}{" "}
                      项绝对误差合计 {l.before} → {l.after} 分钟
                    </p>
                    <button
                      disabled={
                        dirty ||
                        (!l.enabled &&
                          row.history.evidence.some((e) => e.kind === l.kind && Number(e.n) > l.revision))
                      }
                      onClick={() =>
                        run("policy", { kind: l.kind, revision: l.revision, enable: !l.enabled })
                      }
                    >
                      {l.enabled ? "停用本规则" : "用于下一次规划"}
                    </button>
                  </div>
                ))}
              </article>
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
                <strong>
                  {report.errors.length
                    ? "存在冲突，请调整"
                    : report.unknown.length
                      ? "草稿 · 仍需核实"
                      : "已填约束通过"}
                </strong>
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
