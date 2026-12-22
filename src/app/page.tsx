"use client";

import React, { useEffect, useRef, useState } from "react";
import { Butterfly } from "@/components/Butterfly";
import { CardView, type ChatCard } from "@/components/Cards";
import { toast } from "@/components/toast";

interface Msg {
  role: "user" | "assistant";
  content: string;
  cards?: ChatCard[];
}

/* ---------- 轻量 Markdown 渲染（加粗/斜体/行内码/链接/列表/标题，无 HTML 注入） ---------- */

function inlineMd(s: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let last = 0;
  let k = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index));
    const t = m[0];
    if (t.startsWith("**")) out.push(<strong key={k++}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith("`")) out.push(<code key={k++}>{t.slice(1, -1)}</code>);
    else if (t.startsWith("[")) {
      const lm = t.match(/\[([^\]]+)\]\(([^)]+)\)/);
      out.push(
        lm ? (
          <a key={k++} href={lm[2]} target="_blank" rel="noreferrer">
            {lm[1]}
          </a>
        ) : (
          t
        )
      );
    } else out.push(<em key={k++}>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}

function MdText({ text }: { text: string }) {
  return (
    <div className="md">
      {text.split("\n").map((raw, i) => {
        let ln = raw.trimEnd();
        if (!ln.trim()) return <div key={i} className="md-gap" />;
        // 净化残留 Markdown：分隔线、表格分隔行、表格行、引用
        if (/^[-—*·]{3,}$/.test(ln.trim())) return <div key={i} className="md-gap" />;
        if (/^[\s|:-]+$/.test(ln) && ln.includes("|")) return null;
        let isQuote = false;
        if (ln.startsWith(">")) {
          isQuote = true;
          ln = ln.replace(/^>\s?/, "");
        }
        if (ln.startsWith("|")) {
          const cells = ln
            .replace(/^\||\|$/g, "")
            .split("|")
            .map((c) => c.trim())
            .filter(Boolean);
          return (
            <div key={i} className="md-p">
              {inlineMd(cells.join(" · "))}
            </div>
          );
        }
        const bullet = ln.match(/^\s*[-·•]\s+(.*)/);
        const num = ln.match(/^\s*(\d+)[.、．]\s*(.*)/);
        const head = ln.match(/^#{1,4}\s+(.*)/);
        if (head)
          return (
            <div key={i} className="md-head">
              {inlineMd(head[1])}
            </div>
          );
        if (isQuote)
          return (
            <div key={i} className="md-quote">
              {inlineMd(ln)}
            </div>
          );
        if (bullet)
          return (
            <div key={i} className="md-li">
              <span className="md-dot">◆</span>
              <span>{inlineMd(bullet[1])}</span>
            </div>
          );
        if (num)
          return (
            <div key={i} className="md-li">
              <span className="md-num">{num[1]}.</span>
              <span>{inlineMd(num[2])}</span>
            </div>
          );
        return <div key={i} className="md-p">{inlineMd(ln)}</div>;
      })}
    </div>
  );
}

const SUGGESTIONS = [
  "帮我规划一个北京 3 天的行程",
  "湖南博物院有什么看点？",
  "西安两日，喜欢历史，节奏慢一点",
  "你昨晚做了什么梦？",
];

function Typewriter({ text }: { text: string }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(0);
    const step = Math.max(1, Math.ceil(text.length / 80));
    const iv = setInterval(() => {
      setN((v) => {
        if (v + step >= text.length) {
          clearInterval(iv);
          return text.length;
        }
        return v + step;
      });
    }, 22);
    return () => clearInterval(iv);
  }, [text]);
  const done = n >= text.length;
  return (
    <>
      <MdText text={text.slice(0, n)} />
      {!done && <span className="caret" />}
    </>
  );
}

export default function ChatPage() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  function loadSession(id: string) {
    fetch("/api/sessions/" + id)
      .then((r) => r.json())
      .then((d) =>
        setMsgs(
          (d.messages || [])
            .filter((m: Msg) => m.role === "user" || m.role === "assistant")
            .map((m: Msg) => ({ role: m.role, content: m.content, cards: m.cards }))
        )
      )
      .catch(() => {});
  }

  useEffect(() => {
    const sid = localStorage.getItem("midie_sid");
    if (sid) loadSession(sid);
    const onReset = () => setMsgs([]);
    const onLoad = (e: Event) => loadSession((e as CustomEvent).detail as string);
    window.addEventListener("midie-reset-chat", onReset);
    window.addEventListener("midie-load-session", onLoad);
    return () => {
      window.removeEventListener("midie-reset-chat", onReset);
      window.removeEventListener("midie-load-session", onLoad);
    };
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs, loading]);

  async function send(text: string) {
    const t = text.trim();
    if (!t || loading) return;
    setInput("");
    setMsgs((v) => [...v, { role: "user", content: t }]);
    setLoading(true);
    try {
      const r = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: localStorage.getItem("midie_sid"), message: t }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "请求失败");
      localStorage.setItem("midie_sid", data.session_id);
      setMsgs((v) => [...v, { role: "assistant", content: data.reply, cards: data.cards || [] }]);
      window.dispatchEvent(new CustomEvent("midie-sessions"));
    } catch (e) {
      toast(e instanceof Error ? e.message : "出错了", "err");
      setMsgs((v) => [...v, { role: "assistant", content: "抱歉，我刚才走神了（服务异常），再试一次好吗？" }]);
    } finally {
      setLoading(false);
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send(input);
    }
  }

  return (
    <>
      <div className="chat-scroll" ref={scrollRef}>
        {!msgs.length && !loading ? (
          <div className="hero">
            <div className="big-butterfly">
              <Butterfly size={44} />
            </div>
            <h2>
              迷<em>蝶</em>
            </h2>
            <p>会做梦的文旅智能伙伴 · 行程规划 × 博物馆深度 × 自进化记忆</p>
            <div className="chips">
              {SUGGESTIONS.map((s) => (
                <button className="chip" key={s} onClick={() => void send(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="chat-col">
            {msgs.map((m, i) => (
              <div className={`msg ${m.role === "user" ? "user" : "ai"}`} key={i}>
                <div className="avatar">
                  {m.role === "user" ? "我" : <Butterfly size={16} />}
                </div>
                <div className="bubble">
                  {m.role === "assistant" ? <Typewriter text={m.content} /> : m.content}
                  {!!m.cards?.length && (
                    <div className="cards-slot">
                      {m.cards.map((c, j) => (
                        <CardView card={c} key={j} />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="msg ai">
                <div className="avatar">
                  <Butterfly size={16} />
                </div>
                <div className="bubble">
                  <span className="loading-dots">
                    <i />
                    <i />
                    <i />
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      <div className="composer-wrap">
        <div className="composer">
          <textarea
            rows={1}
            value={input}
            placeholder="和迷蝶聊聊你的旅行、博物馆，或任何心事…"
            onChange={(e) => {
              setInput(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = Math.min(e.target.scrollHeight, 160) + "px";
            }}
            onKeyDown={onKeyDown}
          />
          <button className="send-btn" disabled={loading || !input.trim()} onClick={() => void send(input)} aria-label="发送">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="22" y1="2" x2="11" y2="13" />
              <polygon points="22 2 15 22 11 13 2 9 22 2" />
            </svg>
          </button>
        </div>
        <div className="composer-hint">迷蝶每晚做梦整理记忆 · Enter 发送，Shift+Enter 换行</div>
      </div>
    </>
  );
}
