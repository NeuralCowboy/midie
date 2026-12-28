"use client";

import React, { useEffect, useRef, useState } from "react";
import { Butterfly } from "@/components/Butterfly";
import { CardView, type ChatCard } from "@/components/Cards";
import { toast } from "@/components/toast";
import { mdLine } from "@/lib/md";

interface Msg {
  role: "user" | "assistant";
  content: string;
  cards?: ChatCard[];
  /** 流式结束后落库的消息已经上过屏，无需再打字机动画 */
  instant?: boolean;
}

/** 流式回复的实时状态 */
interface Stream {
  content: string;
  cards: ChatCard[];
  status: string;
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
  // 解析结果缓存：流式时同一前缀不重复拆行/内联解析
  const nodes = React.useMemo(
    () =>
      text.split("\n").map((raw, i) => {
        const ln = mdLine(raw);
        if (ln.kind === "gap") return <div key={i} className="md-gap" />;
        if (ln.kind === "skip") return null;
        if (ln.kind === "head")
          return (
            <div key={i} className="md-head">
              {inlineMd(ln.text)}
            </div>
          );
        if (ln.kind === "quote")
          return (
            <div key={i} className="md-quote">
              {inlineMd(ln.text)}
            </div>
          );
        if (ln.kind === "table")
          return (
            <div key={i} className="md-p">
              {inlineMd(ln.cells.join(" · "))}
            </div>
          );
        if (ln.kind === "bullet")
          return (
            <div key={i} className="md-li">
              <span className="md-dot">◆</span>
              <span>{inlineMd(ln.text)}</span>
            </div>
          );
        if (ln.kind === "num")
          return (
            <div key={i} className="md-li">
              <span className="md-num">{ln.marker}.</span>
              <span>{inlineMd(ln.text)}</span>
            </div>
          );
        return (
          <div key={i} className="md-p">
            {inlineMd(ln.text)}
          </div>
        );
      }),
    [text]
  );
  return <div className="md">{nodes}</div>;
}

/** 历史消息行：memo 后流式 delta 只重渲染当前流式气泡，历史行零成本 */
const MessageRow = React.memo(function MessageRow({ m }: { m: Msg }) {
  return (
    <div className={`msg ${m.role === "user" ? "user" : "ai"}`}>
      <div className="avatar">{m.role === "user" ? "我" : <Butterfly size={16} />}</div>
      <div className="bubble">
        {m.role === "assistant" ? (
          m.instant ? (
            <MdText text={m.content} />
          ) : (
            <Typewriter text={m.content} />
          )
        ) : (
          m.content
        )}
        {!!m.cards?.length && (
          <div className="cards-slot">
            {m.cards.map((c, j) => (
              <CardView card={c} key={j} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
});

const SUGGESTIONS = [
  "帮我规划一个北京 3 天的行程",
  "湖南博物院有什么看点？",
  "西安两日，喜欢历史，节奏慢一点",
  "你昨晚做了什么梦？",
];

function Typewriter({ text }: { text: string }) {
  const [prev, setPrev] = useState(text);
  const [n, setN] = useState(0);
  // text 变化时重置进度（渲染期调整 state，React 推荐模式）
  if (prev !== text) {
    setPrev(text);
    setN(0);
  }
  useEffect(() => {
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
  const [stream, setStream] = useState<Stream | null>(null);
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
  }, [msgs, loading, stream]);

  /** 消费 /api/chat 的 SSE 流：meta/status/delta/card/done/error */
  async function send(text: string) {
    const t = text.trim();
    if (!t || loading) return;
    setInput("");
    setMsgs((v) => [...v, { role: "user", content: t }]);
    setLoading(true);
    const acc: Stream = { content: "", cards: [], status: "" };
    const commit = (content: string, cards: ChatCard[], instant = true) => {
      setMsgs((v) => [...v, { role: "assistant", content, cards, instant }]);
      window.dispatchEvent(new CustomEvent("midie-sessions"));
    };
    try {
      const r = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: localStorage.getItem("midie_sid"), message: t }),
      });
      if (!r.ok || !r.body) {
        const d = (await r.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || `请求失败 (HTTP ${r.status})`);
      }
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let finalReply = "";
      let finalCards: ChatCard[] | null = null;
      // delta 合并渲染：高频到达的 delta 攒到下一帧一次性 setState，避免 O(事件数) 次整页渲染
      let raf = 0;
      const flush = () => {
        raf = 0;
        setStream({ ...acc });
      };
      const schedule = () => {
        if (!raf) raf = requestAnimationFrame(flush);
      };
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line.startsWith("data:")) continue;
          let ev: {
            t?: string;
            session_id?: string;
            text?: string;
            card?: ChatCard;
            reply?: string;
            cards?: ChatCard[];
            message?: string;
          };
          try {
            ev = JSON.parse(line.slice(5).trim());
          } catch {
            continue;
          }
          if (ev.t === "meta") {
            if (ev.session_id) localStorage.setItem("midie_sid", ev.session_id);
          } else if (ev.t === "status") {
            acc.status = String(ev.text || "");
            schedule();
          } else if (ev.t === "delta") {
            acc.content += String(ev.text || "");
            acc.status = "";
            schedule();
          } else if (ev.t === "card") {
            if (ev.card) {
              acc.cards = [...acc.cards, ev.card];
              schedule();
            }
          } else if (ev.t === "done") {
            finalReply = String(ev.reply || "");
            finalCards = ev.cards || [];
          } else if (ev.t === "error") {
            throw new Error(String(ev.message || "服务异常"));
          }
        }
      }
      if (raf) cancelAnimationFrame(raf);
      // done 事件为准；连接被掐断时退回已累积的流式内容
      if (finalReply || (finalCards && finalCards.length) || acc.content || acc.cards.length) {
        commit(finalReply || acc.content, finalCards ?? acc.cards);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "出错了";
      if (acc.content || acc.cards.length) {
        toast(msg, "err");
        commit(acc.content, acc.cards);
      } else {
        toast(msg, "err");
        setMsgs((v) => [
          ...v,
          { role: "assistant", content: "抱歉，我刚才走神了（服务异常），再试一次好吗？" },
        ]);
      }
    } finally {
      setStream(null);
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
              <MessageRow m={m} key={i} />
            ))}
            {(loading || stream) && (
              <div className="msg ai">
                <div className="avatar">
                  <Butterfly size={16} />
                </div>
                <div className="bubble">
                  {stream && (stream.content || stream.cards.length) ? (
                    <>
                      <MdText text={stream.content} />
                      <span className="caret" />
                      {!!stream.cards.length && (
                        <div className="cards-slot">
                          {stream.cards.map((c, j) => (
                            <CardView card={c} key={j} />
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <span className="status-line">
                      <span className="loading-dots">
                        <i />
                        <i />
                        <i />
                      </span>
                      {stream?.status || "正在思考…"}
                    </span>
                  )}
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
          <button
            className="send-btn"
            disabled={loading || !input.trim()}
            onClick={() => void send(input)}
            aria-label="发送"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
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
