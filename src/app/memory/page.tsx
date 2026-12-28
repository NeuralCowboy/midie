"use client";

import { useEffect, useState } from "react";

interface Entry {
  id: number;
  layer: string;
  title: string;
  content: string;
  source: string;
}
interface Skill {
  id: number;
  name: string;
  content: string;
  score: number;
  times_used: number;
}

export default function MemoryPage() {
  const [data, setData] = useState<{
    notes: Entry[];
    wiki: Entry[];
    context: Entry[];
    skills: Skill[];
    taste: Record<string, unknown>;
  } | null>(null);

  useEffect(() => {
    fetch("/api/memory")
      .then((r) => r.json())
      .then(setData)
      .catch(() => {});
  }, []);

  if (!data)
    return (
      <div className="page">
        <div className="page-col">
          <div className="page-title">
            <h2>🧠 记忆与技能</h2>
          </div>
        </div>
      </div>
    );

  const layer = (title: string, items: Entry[]) => (
    <>
      <div className="mem-layer-title">{title}</div>
      {items.length ? (
        items.map((e) => (
          <div className="mem-item" key={e.id}>
            <b>{e.title}</b>
            <span style={{ fontSize: 10.5, color: "var(--text-faint)", marginLeft: 8 }}>
              来源: {e.source === "dream" ? "🌙 梦境" : e.source === "seed" ? "种子" : "会话"}
            </span>
            <p>{e.content}</p>
          </div>
        ))
      ) : (
        <div className="mem-item" style={{ color: "var(--text-faint)", fontSize: 12.5 }}>
          暂无
        </div>
      )}
    </>
  );

  return (
    <div className="page">
      <div className="page-col">
        <div className="page-title">
          <h2>🧠 记忆与技能</h2>
        </div>
        <div className="page-sub">
          四层记忆结构（对齐 Anthropic agent memory）：会话记录 → 笔记 → 知识库 wiki → 启动上下文。dreaming
          在层与层之间搬运知识。
        </div>
        {layer("① 启动上下文（每次会话预载）", data.context)}
        {layer("② 记忆笔记", data.notes)}
        {layer("③ 知识库 Wiki", data.wiki)}
        <div className="mem-layer-title">④ 沉淀技能</div>
        {data.skills.length ? (
          data.skills.map((s) => (
            <div className="mem-item" key={s.id}>
              <b>{s.name}</b>
              <span style={{ fontSize: 10.5, color: "var(--text-faint)", marginLeft: 8 }}>
                置信 {s.score.toFixed(2)} · 使用 {s.times_used} 次
              </span>
              <p>{s.content}</p>
              <div className="skill-bar">
                <i style={{ width: `${Math.min(100, s.score * 100)}%` }} />
              </div>
            </div>
          ))
        ) : (
          <div className="mem-item" style={{ color: "var(--text-faint)", fontSize: 12.5 }}>
            暂无技能——做梦后迷蝶会沉淀规划套路
          </div>
        )}
        <div className="mem-layer-title">⑤ 偏好画像</div>
        <div className="mem-item">
          {Object.keys(data.taste).length ? (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {Object.entries(data.taste).map(([k, v]) => (
                <span className="mtag" key={k}>
                  {k}: {Array.isArray(v) ? v.join("、") : JSON.stringify(v)}
                </span>
              ))}
            </div>
          ) : (
            <span style={{ fontSize: 12.5, color: "var(--text-faint)" }}>
              暂无画像——多和迷蝶聊天、点卡片反馈，画像会自动长出
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
