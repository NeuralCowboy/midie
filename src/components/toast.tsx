"use client";

import { useEffect, useState } from "react";

export type ToastType = "ok" | "err";

export function toast(msg: string, type: ToastType = "ok") {
  window.dispatchEvent(new CustomEvent("midie-toast", { detail: { msg, type } }));
}

export function ToastHost() {
  const [items, setItems] = useState<{ id: number; msg: string; type: ToastType }[]>([]);
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent).detail as { msg: string; type: ToastType };
      const id = Date.now() + Math.random();
      setItems((v) => [...v, { id, ...d }]);
      setTimeout(() => setItems((v) => v.filter((x) => x.id !== id)), 3200);
    };
    window.addEventListener("midie-toast", on);
    return () => window.removeEventListener("midie-toast", on);
  }, []);
  return (
    <div className="toast-wrap">
      {items.map((t) => (
        <div key={t.id} className={`toast ${t.type}`}>
          {t.msg}
        </div>
      ))}
    </div>
  );
}
