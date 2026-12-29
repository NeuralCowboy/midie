"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Butterfly } from "./Butterfly";
import { EvoButterfly } from "./EvoButterfly";
import { ToastHost, toast } from "./toast";

interface Session {
  id: string;
  title: string;
  c: number;
}

const NAV = [
  {
    href: "/",
    label: "对话",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    ),
  },
  {
    href: "/dream",
    label: "梦境日志",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
      </svg>
    ),
  },
  {
    href: "/atlas",
    label: "地图图谱",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6" />
        <line x1="8" y1="2" x2="8" y2="18" />
        <line x1="16" y1="6" x2="16" y2="22" />
      </svg>
    ),
  },
  {
    href: "/memory",
    label: "记忆与技能",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <polygon points="12 2 2 7 12 12 22 7 12 2" />
        <polyline points="2 17 12 22 22 17" />
        <polyline points="2 12 12 17 22 12" />
      </svg>
    ),
  },
  {
    href: "/settings",
    label: "设置",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </svg>
    ),
  },
];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [sessions, setSessions] = useState<Session[]>([]);
  const [configured, setConfigured] = useState(false);
  const [open, setOpen] = useState(false);
  const [activeSid, setActiveSid] = useState<string | null>(null);

  const refresh = () => {
    fetch("/api/sessions")
      .then((r) => r.json())
      .then((d) => setSessions(d.sessions || []))
      .catch(() => {});
  };

  useEffect(() => {
    refresh();
    // 挂载时从 localStorage 恢复选中会话：外部系统 → state 的合法同步，故豁免本行
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setActiveSid(localStorage.getItem("midie_sid"));
    const onNew = () => refresh();
    const onReset = () => setActiveSid(null);
    window.addEventListener("midie-sessions", onNew);
    window.addEventListener("midie-reset-chat", onReset);
    return () => {
      window.removeEventListener("midie-sessions", onNew);
      window.removeEventListener("midie-reset-chat", onReset);
    };
  }, []);

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((d) => setConfigured(d.provider !== "demo" && !!d.hasKey))
      .catch(() => {});
  }, []);

  function newChat() {
    localStorage.removeItem("midie_sid");
    setActiveSid(null);
    setOpen(false);
    router.push("/");
    window.dispatchEvent(new CustomEvent("midie-reset-chat"));
  }

  function selectSession(id: string) {
    localStorage.setItem("midie_sid", id);
    setActiveSid(id);
    setOpen(false);
    if (pathname !== "/") router.push("/");
    window.dispatchEvent(new CustomEvent("midie-load-session", { detail: id }));
  }

  async function del(id: string) {
    await fetch("/api/sessions/" + id, { method: "DELETE" }).catch(() => {});
    if (localStorage.getItem("midie_sid") === id) {
      localStorage.removeItem("midie_sid");
      setActiveSid(null);
      router.push("/");
      window.dispatchEvent(new CustomEvent("midie-reset-chat"));
    }
    refresh();
    toast("对话已删除");
  }

  return (
    <div className="shell">
      <aside className={`sidebar ${open ? "open" : ""}`}>
        <div className="brand">
          <div className="butterfly">
            <Butterfly />
          </div>
          <div>
            <h1>
              迷<em>蝶</em>
            </h1>
            <p>MiDie · 会做梦的文旅伙伴</p>
          </div>
        </div>
        <button className="new-chat" onClick={newChat}>
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
          新对话
        </button>
        <div className="sess-label">对话历史</div>
        <div className="sess-list">
          {sessions.map((s) => (
            <div
              key={s.id}
              className={`sess-item ${activeSid === s.id ? "active" : ""}`}
              onClick={() => selectSession(s.id)}
            >
              <span className="t">{s.title}</span>
              <button
                className="x"
                onClick={(e) => {
                  e.stopPropagation();
                  void del(s.id);
                }}
              >
                ✕
              </button>
            </div>
          ))}
          {!sessions.length && (
            <div style={{ fontSize: 12, color: "var(--text-faint)", padding: "8px 10px" }}>还没有对话</div>
          )}
        </div>
        <nav className="side-nav">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={`nav-item ${pathname === n.href ? "active" : ""}`}>
              {n.icon}
              {n.label}
            </Link>
          ))}
        <Link className="nav-item" href="/trips">◎　旅行工作台</Link>
        </nav>
        <div className="side-status">
          <span className={`dot ${configured ? "on" : ""}`} />
          {configured ? "大模型已连接" : "演示模式 · 去设置连接 AI"}
        </div>
      </aside>
      <main className="main">
        <button className="menu-btn" onClick={() => setOpen(!open)} aria-label="菜单">
          ☰
        </button>
        {children}
        {!pathname.startsWith("/atlas") && <EvoButterfly />}
        <ToastHost />
      </main>
    </div>
  );
}
