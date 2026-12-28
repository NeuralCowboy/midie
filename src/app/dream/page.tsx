"use client";

import { useEffect, useState } from "react";
import { toast } from "@/components/toast";
import { pingEvolve } from "@/components/evolve";

interface DreamChange {
  op: string;
  layer: string;
  title: string;
  content: string;
  reason: string;
}
interface Dream {
  id: string;
  created_at: string;
  summary: string;
  insights: string[];
  changes: DreamChange[];
  gaps: string[];
  applied: boolean;
  mode: string;
}

const OP_LABEL: Record<string, string> = {
  add: "新增",
  correct: "纠错",
  merge: "合并",
  promote: "提升",
  archive: "归档",
};

export default function DreamPage() {
  const [dreams, setDreams] = useState<Dream[]>([]);
  const [lastAt, setLastAt] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  function refresh() {
    fetch("/api/dream")
      .then((r) => r.json())
      .then((d) => {
        setDreams(d.dreams || []);
        setLastAt(d.lastDreamAt);
      })
      .catch(() => {});
  }
  useEffect(refresh, []);

  async function runDream() {
    setRunning(true);
    try {
      const r = await fetch("/api/dream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ run: true }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "做梦失败");
      toast("迷蝶做了一场梦 🌙");
      pingEvolve();
      refresh();
    } catch (e) {
      toast(e instanceof Error ? e.message : "出错了", "err");
    } finally {
      setRunning(false);
    }
  }

  async function apply(id: string) {
    await fetch("/api/dream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apply: id }),
    }).catch(() => {});
    toast("已应用这场梦的记忆变更");
    refresh();
  }

  return (
    <div className="page">
      <div className="page-col">
        <div className="page-title">
          <h2>🌙 梦境日志</h2>
          <button className="btn btn-primary" disabled={running} onClick={() => void runDream()}>
            {running ? "梦中…" : "让迷蝶做梦"}
          </button>
        </div>
        <div className="page-sub">
          每天夜里（或手动触发），迷蝶回放会话与记忆：纠错、合并、提升洞见、填补知识缺口——就像睡眠时大脑整理记忆。
          {lastAt ? ` 上一次做梦：${new Date(lastAt).toLocaleString("zh-CN")}` : " 还没有做过梦。"}
        </div>

        {dreams.map((d) => (
          <div className="card dream-card" key={d.id} style={{ marginBottom: 14 }}>
            <h3>
              梦 · {new Date(d.created_at).toLocaleString("zh-CN")}
              <span
                className="op-badge"
                style={{
                  marginLeft: 8,
                  background: d.mode === "llm" ? "rgba(56,189,248,.14)" : "rgba(255,255,255,.08)",
                  color: d.mode === "llm" ? "var(--sky)" : "var(--text-dim)",
                }}
              >
                {d.mode === "llm" ? "AI 之梦" : "演示之梦"}
              </span>
              <span className="op-badge op-promote" style={{ marginLeft: 6 }}>
                {d.applied ? "已应用" : "待应用"}
              </span>
            </h3>
            <div className="dream-summary">{d.summary}</div>
            {!!d.insights.length && (
              <>
                <div className="mem-layer-title">跨会话洞察</div>
                {d.insights.map((s, i) => (
                  <div className="insight" key={i}>
                    {s}
                  </div>
                ))}
              </>
            )}
            {!!d.changes.length && (
              <>
                <div className="mem-layer-title">记忆变更</div>
                {d.changes.map((c, i) => (
                  <div className="change-row" key={i}>
                    <span className={`op-badge op-${c.op}`}>{OP_LABEL[c.op] || c.op}</span> <b>[{c.layer}]</b>{" "}
                    {c.title}
                    <div style={{ color: "var(--text-faint)", fontSize: 11.5, marginTop: 2 }}>
                      {c.content}
                    </div>
                  </div>
                ))}
              </>
            )}
            {!!d.gaps.length && (
              <>
                <div className="mem-layer-title">发现的知识缺口</div>
                {d.gaps.map((g, i) => (
                  <div className="insight" key={i}>
                    {g}
                  </div>
                ))}
              </>
            )}
            {!d.applied && (
              <div style={{ marginTop: 12 }}>
                <button className="btn" onClick={() => void apply(d.id)}>
                  应用这场梦 →
                </button>
              </div>
            )}
          </div>
        ))}
        {!dreams.length && !running && (
          <div className="card">
            <div className="sub" style={{ textAlign: "center", padding: "20px 0" }}>
              还没有梦。先聊聊你的旅行，再点「让迷蝶做梦」看看它学到了什么。
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
