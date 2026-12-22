"use client";

import { useEffect, useState } from "react";
import { ButterflyArt } from "./ButterflyArt";

/**
 * 青花小蝴蝶：迷蝶自进化的可视化信使。
 * 平时缓缓扇翅漂浮；每当信号被吸收 / 梦境整理完成，它急促扇翅、跃起并散出光晕。
 */
export function EvoButterfly() {
  const [flapping, setFlapping] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const on = () => {
      setFlapping(true);
      clearTimeout(timer);
      timer = setTimeout(() => setFlapping(false), 1600);
    };
    window.addEventListener("midie-evolve", on);
    return () => {
      window.removeEventListener("midie-evolve", on);
      clearTimeout(timer);
    };
  }, []);

  return (
    <div className={`evo-butterfly ${flapping ? "flapping" : ""}`} aria-hidden>
      <ButterflyArt size={42} variant="porcelain" />
      <span className="evo-halo" />
    </div>
  );
}
