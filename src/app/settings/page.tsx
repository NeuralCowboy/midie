"use client";

import { useEffect, useState } from "react";
import { toast } from "@/components/toast";

export default function SettingsPage() {
  const [provider, setProvider] = useState("demo");
  const [baseUrl, setBaseUrl] = useState("");
  const [model, setModel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [autoDream, setAutoDream] = useState(true);
  const [dreamHour, setDreamHour] = useState(3);
  const [hasKey, setHasKey] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((d) => {
        setProvider(d.provider);
        setBaseUrl(d.baseUrl);
        setModel(d.model);
        setAutoDream(d.autoDream);
        setDreamHour(d.dreamHour);
        setHasKey(d.hasKey);
      })
      .catch(() => {});
  }, []);

  async function save(silent = false): Promise<boolean> {
    const r = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        provider,
        baseUrl,
        model,
        autoDream,
        dreamHour,
        apiKey: apiKey || "__KEEP__",
      }),
    });
    const d = await r.json();
    if (!r.ok) {
      if (!silent) toast(d.error || "保存失败", "err");
      return false;
    }
    setHasKey(d.hasKey);
    setApiKey("");
    if (!silent) toast("设置已保存");
    return true;
  }

  async function saveAndTest() {
    setBusy(true);
    try {
      const ok = await save(true);
      if (!ok) return;
      const r = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ test: true }),
      });
      const d = await r.json();
      if (d.ok) toast(`连接成功：${d.reply}`);
      else toast(d.error || "连接失败", "err");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <div className="page-col" style={{ maxWidth: 560 }}>
        <div className="page-title">
          <h2>⚙️ 设置</h2>
        </div>
        <div className="page-sub">
          迷蝶兼容任何 OpenAI 接口格式的服务（DeepSeek / OpenAI / 通义 / 本地 Ollama…），也支持 Anthropic
          原生接口。 不配置也可以以演示模式体验全部功能。
        </div>
        <div className="card">
          <div className="field">
            <label>模型服务</label>
            <select value={provider} onChange={(e) => setProvider(e.target.value)}>
              <option value="demo">演示模式（无需 API）</option>
              <option value="openai">OpenAI 兼容接口</option>
              <option value="anthropic">Anthropic</option>
            </select>
          </div>
          <div className="field">
            <label>API 地址（Base URL）</label>
            <input
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://api.deepseek.com/v1"
            />
          </div>
          <div className="field">
            <label>模型名称</label>
            <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="deepseek-chat" />
          </div>
          <div className="field">
            <label>
              API Key {hasKey && <span style={{ color: "var(--ok)" }}>（已保存，留空保持不变）</span>}
            </label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={hasKey ? "••••••" : "sk-..."}
            />
          </div>
          <div className="field">
            <label>
              <input
                type="checkbox"
                checked={autoDream}
                onChange={(e) => setAutoDream(e.target.checked)}
                style={{ width: "auto", marginRight: 8 }}
              />
              每晚自动做梦（整理记忆）
            </label>
          </div>
          <div className="field">
            <label>做梦时刻（小时）</label>
            <input
              type="number"
              min={0}
              max={23}
              value={dreamHour}
              onChange={(e) => setDreamHour(Number(e.target.value))}
            />
          </div>
          <div style={{ display: "flex", gap: 9, marginTop: 6 }}>
            <button className="btn btn-primary" disabled={busy} onClick={() => void save()}>
              保存
            </button>
            <button className="btn" disabled={busy} onClick={() => void saveAndTest()}>
              {busy ? "测试中…" : "保存并测试连接"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
