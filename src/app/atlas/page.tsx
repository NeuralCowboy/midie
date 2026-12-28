"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CITIES,
  REL_META,
  STORY_LINKS,
  TYPE_META,
  citySubgraph,
  type AtlasEdge,
  type AtlasNode,
  type CityInfo,
  type NodeType,
  type RelType,
  type StoryLink,
} from "@/lib/atlas-data";
import { mergeAtlas } from "@/lib/atlas-merge";
import { GAZETTEER, MAP_H, MAP_W, project } from "@/lib/atlas-map";
import { IMG } from "@/lib/media";

/* ---------------- 工具 ---------------- */

function mulberry32(a: number) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Pt {
  x: number;
  y: number;
}

/** 通用力导向布局 */
function forceLayout(
  nodes: AtlasNode[],
  edges: AtlasEdge[],
  homeOf: (n: AtlasNode) => Pt,
  W: number,
  H: number,
  seed = 20261222
): Record<string, Pt> {
  const rnd = mulberry32(seed);
  const pos: Record<string, Pt> = {};
  for (const n of nodes)
    pos[n.id] = { x: homeOf(n).x + (rnd() - 0.5) * 50, y: homeOf(n).y + (rnd() - 0.5) * 50 };
  const LEN: Record<RelType, number> = {
    located: 130,
    houses: 95,
    belongs: 105,
    route: 170,
    theme: 210,
    origin: 160,
    person: 110,
  };
  const SCALE: Record<RelType, number> = {
    located: 1,
    houses: 1,
    belongs: 0.45,
    route: 0.6,
    theme: 0.22,
    origin: 0.3,
    person: 0.8,
  };
  const idx = new Map(nodes.map((n, i) => [n.id, i]));
  const P = nodes.map((n) => pos[n.id]);
  for (let it = 0; it < 350; it++) {
    for (let i = 0; i < P.length; i++) {
      for (let j = i + 1; j < P.length; j++) {
        let dx = P[i].x - P[j].x;
        let dy = P[i].y - P[j].y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 1) {
          dx = rnd() - 0.5;
          dy = rnd() - 0.5;
          d2 = 1;
        }
        const d = Math.sqrt(d2);
        const f = Math.min(5500 / d2, 16);
        P[i].x += (dx / d) * f;
        P[i].y += (dy / d) * f;
        P[j].x -= (dx / d) * f;
        P[j].y -= (dy / d) * f;
      }
    }
    for (const e of edges) {
      const ia = idx.get(e.from);
      const ib = idx.get(e.to);
      if (ia == null || ib == null) continue;
      const a = P[ia];
      const b = P[ib];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.max(Math.sqrt(dx * dx + dy * dy), 1);
      const f = (d - LEN[e.rel]) * 0.018 * SCALE[e.rel];
      a.x += (dx / d) * f;
      a.y += (dy / d) * f;
      b.x -= (dx / d) * f;
      b.y -= (dy / d) * f;
    }
    nodes.forEach((n, i) => {
      const h = homeOf(n);
      const g = n.type === "city" ? 0.3 : 0.1;
      P[i].x += (h.x - P[i].x) * g;
      P[i].y += (h.y - P[i].y) * g;
      P[i].x = Math.min(Math.max(P[i].x, 50), W - 50);
      P[i].y = Math.min(Math.max(P[i].y, 44), H - 56);
    });
  }
  nodes.forEach((n, i) => (pos[n.id] = P[i]));
  return pos;
}

/** 全局布局：城市按真实地理落点、主题居中、馆/景点/文物向所属城市聚拢（支持动态合并数据） */
const GW = 1200;
const GH = 800;
function layoutGlobal(nodes: AtlasNode[], edges: AtlasEdge[]): Record<string, Pt> {
  const home: Record<string, Pt> = {};
  const cities = nodes.filter((n) => n.type === "city");
  cities.forEach((c, i) => {
    // 静态城市节点不带坐标 → 按 id/名称回查 GAZETTEER 拿真实经纬度
    const gaz = GAZETTEER.find((g) => g.id === c.id) || GAZETTEER.find((g) => g.name === c.name);
    const lng = c.lng ?? gaz?.lng;
    const lat = c.lat ?? gaz?.lat;
    if (lng && lat) {
      // 真实经纬度 → 全局画布（保持地理相对位置：上海在最东、西安在最西）
      const [mx, my] = project(lng, lat);
      home[c.id] = { x: GW * 0.05 + (mx / MAP_W) * GW * 0.9, y: GH * 0.06 + (my / MAP_H) * GH * 0.88 };
    } else {
      const a = (i / cities.length) * Math.PI * 2 - Math.PI / 2;
      home[c.id] = { x: GW / 2 + 470 * Math.cos(a), y: GH / 2 + 320 * Math.sin(a) };
    }
  });
  // 画布填充：五城皆处东部季风区，原始投影过密 → 以城市包围盒做等比放大（不失真、相对地理关系不变）
  const withGeo = cities.filter(
    (c) => home[c.id] && GAZETTEER.some((g) => g.id === c.id || g.name === c.name)
  );
  if (withGeo.length >= 2) {
    const xs = withGeo.map((c) => home[c.id].x);
    const ys = withGeo.map((c) => home[c.id].y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const k = Math.min((GW * 0.62) / Math.max(maxX - minX, 1), (GH * 0.62) / Math.max(maxY - minY, 1));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    for (const c of withGeo) {
      home[c.id].x = GW / 2 + (home[c.id].x - cx) * k;
      home[c.id].y = GH / 2 + (home[c.id].y - cy) * k;
    }
  }
  // 锚点避让：地理上过近的城市（苏州/上海）沿连线推开，避免子图重叠
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < cities.length; i++) {
      for (let j = i + 1; j < cities.length; j++) {
        const a = home[cities[i].id];
        const b = home[cities[j].id];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d = Math.hypot(dx, dy);
        if (d < 165) {
          if (d < 1) {
            dx = 1;
            dy = 0;
            d = 1;
          }
          const push = (165 - d) / 2;
          a.x -= (dx / d) * push;
          a.y -= (dy / d) * push;
          b.x += (dx / d) * push;
          b.y += (dy / d) * push;
        }
      }
    }
  }
  for (const c of cities) {
    home[c.id].x = Math.min(Math.max(home[c.id].x, 90), GW - 90);
    home[c.id].y = Math.min(Math.max(home[c.id].y, 80), GH - 90);
  }
  const themes = nodes.filter((n) => n.type === "theme");
  themes.forEach((t, i) => {
    const a = (i / themes.length) * Math.PI * 2 + 0.35;
    home[t.id] = { x: GW / 2 + 135 * Math.cos(a), y: GH / 2 + 110 * Math.sin(a) };
  });
  const byCity = new Map<string, AtlasNode[]>();
  // city 字段兼容中文名（"北京"）与节点 id（"beijing"/"city-xxx"）
  const cidByName = new Map(cities.map((c) => [c.name, c.id]));
  for (const n of nodes) {
    if (n.type === "city" || n.type === "theme" || n.type === "figure") continue;
    const key = (n.city && (home[n.city] ? n.city : cidByName.get(n.city))) || "beijing";
    if (!byCity.has(key)) byCity.set(key, []);
    byCity.get(key)!.push(n);
  }
  for (const [cityId, list] of byCity) {
    const h = home[cityId] || { x: GW / 2, y: GH / 2 };
    // 第一轮：馆/景点绕城市锚点落位（文物要等馆藏博物馆定好位，第二轮再放）
    list.forEach((n, i) => {
      if (n.type === "relic") return;
      const a = (i / Math.max(list.length, 1)) * Math.PI * 2 + 0.7;
      const r = n.type === "museum" ? 115 : 88;
      home[n.id] = { x: h.x + r * Math.cos(a), y: h.y + r * Math.sin(a) };
    });
  }
  for (const [cityId, list] of byCity) {
    const h = home[cityId] || { x: GW / 2, y: GH / 2 };
    list.forEach((n, i) => {
      if (n.type !== "relic") return;
      const museum = nodes.find(
        (e) =>
          e.type === "museum" && edges.some((ed) => ed.rel === "houses" && ed.from === e.id && ed.to === n.id)
      );
      const base = (museum && home[museum.id]) || h;
      home[n.id] = { x: base.x + 60 * Math.cos(i * 2.1), y: base.y + 60 * Math.sin(i * 2.1) };
    });
  }
  // 人物：跟随其最强关联
  for (const n of nodes.filter((x) => x.type === "figure")) {
    const e = edges.find((ed) => ed.rel === "person" && ed.from === n.id);
    const base = (e && home[e.to]) || { x: GW / 2, y: GH / 2 };
    home[n.id] = { x: base.x + 45, y: base.y - 45 };
  }
  return forceLayout(nodes, edges, (n) => home[n.id], GW, GH);
}

/** 城市子图布局：城市居中，馆/文物/景点/主题分层环绕 */
const CW = 960;
const CH = 640;
function layoutCity(cityId: string, nodes: AtlasNode[], edges: AtlasEdge[]): Record<string, Pt> {
  const sub = citySubgraph(cityId, nodes, edges);
  const home: Record<string, Pt> = {};
  const center = { x: CW / 2, y: CH / 2 };
  home[cityId] = center;
  const museums = sub.nodes.filter((n) => n.type === "museum");
  const spots = sub.nodes.filter((n) => n.type === "spot");
  const relics = sub.nodes.filter((n) => n.type === "relic");
  const themes = sub.nodes.filter((n) => n.type === "theme");
  const figures = sub.nodes.filter((n) => n.type === "figure");
  const ring = (list: AtlasNode[], r: number, phase = 0) =>
    list.forEach((n, i) => {
      const a = (i / Math.max(list.length, 1)) * Math.PI * 2 + phase;
      home[n.id] = { x: center.x + r * Math.cos(a) * 1.25, y: center.y + r * Math.sin(a) * 0.85 };
    });
  ring(museums, 105, 0.4);
  ring(spots, 215, 0.9);
  // 文物贴着自己的博物馆
  for (const n of relics) {
    const e = sub.edges.find((ed) => ed.rel === "houses" && ed.to === n.id);
    const base = (e && home[e.from]) || center;
    const a = Math.atan2(base.y - center.y, base.x - center.x);
    home[n.id] = { x: base.x + 62 * Math.cos(a), y: base.y + 62 * Math.sin(a) };
  }
  ring(themes, 265, 0.2);
  ring(figures, 90, 2.2);
  return forceLayout(sub.nodes, sub.edges, (n) => home[n.id], CW, CH, 777);
}

/* ---------------- 节点形状 ---------------- */

function NodeShape({
  n,
  p,
  dim,
  hot,
  onHover,
  onClick,
}: {
  n: AtlasNode;
  p: Pt;
  dim: boolean;
  hot: boolean;
  onHover: (id: string | null) => void;
  onClick: (id: string) => void;
}) {
  const op = dim ? 0.14 : 1;
  const fill =
    n.type === "city"
      ? "url(#cityGrad)"
      : n.type === "museum"
        ? "#2b4c9b"
        : n.type === "relic"
          ? "#a8863f"
          : n.type === "theme"
            ? "#b05cae"
            : n.type === "figure"
              ? "#6b5ca8"
              : "#4f7d70";
  return (
    <g
      opacity={op}
      style={{ cursor: "pointer", transition: "opacity .2s" }}
      onMouseEnter={() => onHover(n.id)}
      onMouseLeave={() => onHover(null)}
      onClick={() => onClick(n.id)}
    >
      {n.type === "city" && (
        <>
          <circle cx={p.x} cy={p.y} r={hot ? 20 : 17} fill={fill} stroke="#fff" strokeWidth="2.5" />
          <text
            x={p.x}
            y={p.y + 4.5}
            textAnchor="middle"
            fontSize="13"
            fontWeight={700}
            fill="#fff"
            fontFamily="var(--serif)"
          >
            {n.name[0]}
          </text>
        </>
      )}
      {n.type === "museum" && (
        <circle cx={p.x} cy={p.y} r={hot ? 13 : 11} fill={fill} stroke="#fff" strokeWidth="2" />
      )}
      {n.type === "spot" && (
        <circle cx={p.x} cy={p.y} r={hot ? 8.5 : 7} fill={fill} stroke="#fff" strokeWidth="1.8" />
      )}
      {n.type === "relic" && (
        <rect
          x={p.x - 7}
          y={p.y - 7}
          width="14"
          height="14"
          rx="3"
          transform={`rotate(45 ${p.x} ${p.y})`}
          fill={fill}
          stroke="#fff"
          strokeWidth="1.8"
        />
      )}
      {n.type === "theme" && (
        <polygon
          points={Array.from({ length: 6 }, (_, i) => {
            const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
            const r = hot ? 12.5 : 11;
            return `${p.x + r * Math.cos(a)},${p.y + r * Math.sin(a)}`;
          }).join(" ")}
          fill={fill}
          stroke="#fff"
          strokeWidth="1.8"
        />
      )}
      {n.type === "figure" && (
        <polygon
          points={`${p.x},${p.y - 10} ${p.x + 9.5},${p.y + 7} ${p.x - 9.5},${p.y + 7}`}
          fill={fill}
          stroke="#fff"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      )}
      <text
        x={p.x}
        y={p.y + (n.type === "city" ? 32 : n.type === "spot" ? 20 : 24)}
        textAnchor="middle"
        fontSize={n.type === "city" ? 12.5 : n.type === "spot" ? 9.5 : 10.5}
        fontWeight={n.type === "city" || n.type === "museum" ? 700 : 500}
        fill={dim ? "rgba(74,88,120,.3)" : n.type === "city" ? "#1e3670" : "#4a5878"}
      >
        {n.name}
      </text>
    </g>
  );
}

/* ---------------- 详情面板 ---------------- */

function NodePanel({
  id,
  nodes,
  edges,
  onClose,
  onSelect,
  relOn,
}: {
  id: string;
  nodes: AtlasNode[];
  edges: AtlasEdge[];
  onClose: () => void;
  onSelect: (id: string) => void;
  relOn: Record<RelType, boolean>;
}) {
  const sel = nodes.find((n) => n.id === id);
  if (!sel) return null;
  const selEdges = edges.filter((e) => (e.from === sel.id || e.to === sel.id) && relOn[e.rel]);
  // city 可能是中文名或节点 id → 统一显示城市名
  const selCityName = sel.city
    ? nodes.find((n) => n.type === "city" && (n.id === sel.city || n.name === sel.city))?.name || sel.city
    : null;
  return (
    <aside className="atlas-panel">
      <div className="atlas-panel-head">
        <b>{sel.name}</b>
        <button onClick={onClose}>✕</button>
      </div>
      {IMG[sel.id] && (
        <img className="img-banner" src={IMG[sel.id]} alt={sel.name} referrerPolicy="no-referrer" />
      )}
      <div className="atlas-panel-meta">
        <span className="mtag">{TYPE_META[sel.type].label}</span>
        {selCityName && <span className="mtag">{selCityName}</span>}
      </div>
      <p className="atlas-panel-desc">{sel.desc}</p>
      <div className="mem-layer-title">关系（{selEdges.length}）</div>
      <div className="atlas-rels">
        {selEdges.map((e, i) => {
          const other = e.from === sel.id ? e.to : e.from;
          const on = nodes.find((n) => n.id === other);
          return (
            <div className="atlas-rel" key={i} onClick={() => on && onSelect(on.id)}>
              <span className="atlas-rel-dot" style={{ background: REL_META[e.rel].color }} />
              <span className="atlas-rel-name">{on?.name}</span>
              <span className="atlas-rel-label" style={{ color: REL_META[e.rel].color }}>
                {REL_META[e.rel].label} · {e.label}
              </span>
            </div>
          );
        })}
      </div>
    </aside>
  );
}

/* ---------------- 全国地图 ---------------- */

const STORY_KIND_META: Record<StoryLink["kind"], { label: string; color: string }> = {
  relic: { label: "文物 journey", color: "#a8863f" },
  route: { label: "水线", color: "#4f7d70" },
  home: { label: "回归", color: "#b3543f" },
  idea: { label: "对话", color: "#6b5ca8" },
};

function storyPath(a: [number, number], b: [number, number]): string {
  const [x1, y1] = a;
  const [x2, y2] = b;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const d = Math.sqrt(dx * dx + dy * dy) || 1;
  const cx = mx - (dy / d) * d * 0.18;
  const cy = my + (dx / d) * d * 0.18;
  return `M${x1},${y1} Q${cx},${cy} ${x2},${y2}`;
}

function ChinaMap({
  cities,
  nodes,
  activeStory,
  onStory,
  onCity,
}: {
  cities: CityInfo[];
  nodes: AtlasNode[];
  activeStory: string;
  onStory: (id: string) => void;
  onCity: (id: string) => void;
}) {
  const [hover, setHover] = useState<string | null>(null);

  // 城市落点：真实经纬度投影 + 过近城市（苏州/上海）沿连线微推开
  const anchor = useMemo(() => {
    const pts = cities.map((c) => ({ id: c.id, p: project(c.lng, c.lat) }));
    const off = new Map<string, [number, number]>();
    for (let i = 0; i < pts.length; i++)
      for (let j = i + 1; j < pts.length; j++) {
        const dx = pts[j].p[0] - pts[i].p[0];
        const dy = pts[j].p[1] - pts[i].p[1];
        const d = Math.hypot(dx, dy);
        if (d > 0.5 && d < 34) {
          const push = (34 - d) / 2 + 1;
          const ux = dx / d;
          const uy = dy / d;
          const a = off.get(pts[i].id) || [0, 0];
          const b = off.get(pts[j].id) || [0, 0];
          off.set(pts[i].id, [a[0] - ux * push, a[1] - uy * push]);
          off.set(pts[j].id, [b[0] + ux * push, b[1] + uy * push]);
        }
      }
    const m = new Map<string, [number, number]>();
    for (const pt of pts) {
      const o = off.get(pt.id) || [0, 0];
      m.set(pt.id, [pt.p[0] + o[0], pt.p[1] + o[1]]);
    }
    return m;
  }, [cities]);

  // 经纬网
  const graticule: { x1: number; y1: number; x2: number; y2: number }[] = [];
  for (let lng = 80; lng <= 130; lng += 10) {
    const [x1, y1] = project(lng, 18);
    const [x2, y2] = project(lng, 53);
    graticule.push({ x1, y1, x2, y2 });
  }
  for (let lat = 20; lat <= 50; lat += 10) {
    const [x1, y1] = project(73, lat);
    const [x2, y2] = project(135.5, lat);
    graticule.push({ x1, y1, x2, y2 });
  }

  return (
    <div className="map-body">
      <div className="atlas-canvas map-canvas">
        <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} preserveAspectRatio="xMidYMid meet">
          <defs>
            <linearGradient id="cityGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#274690" />
              <stop offset="1" stopColor="#79a6d2" />
            </linearGradient>
          </defs>
          {/* 经纬网（纯坐标参考，无任何国境线/底图） */}
          {graticule.map((g, i) => (
            <line
              key={i}
              x1={g.x1}
              y1={g.y1}
              x2={g.x2}
              y2={g.y2}
              stroke="rgba(43,76,155,.05)"
              strokeWidth="1"
            />
          ))}
          {/* 故事线 */}
          {STORY_LINKS.filter((s) => s.from !== s.to).map((s) => {
            const d = storyPath(anchor.get(s.from)!, anchor.get(s.to)!);
            const active = activeStory === s.id;
            const color = STORY_KIND_META[s.kind].color;
            return (
              <g key={s.id} style={{ cursor: "pointer" }} onClick={() => onStory(s.id)}>
                <path
                  d={d}
                  fill="none"
                  stroke={color}
                  strokeWidth={active ? 2.6 : 1.4}
                  opacity={active ? 0.95 : 0.3}
                  strokeDasharray={s.kind === "idea" ? "6 5" : undefined}
                  style={{ transition: "opacity .4s, stroke-width .4s" }}
                />
                <circle r={active ? 4 : 3} fill={color} opacity={active ? 1 : 0.55}>
                  <animateMotion dur="3.4s" repeatCount="indefinite" path={d} />
                </circle>
                {active && (
                  <circle r="7" fill="none" stroke={color} strokeWidth="1" opacity=".5">
                    <animateMotion dur="3.4s" repeatCount="indefinite" path={d} />
                  </circle>
                )}
              </g>
            );
          })}
          {/* 回归脉冲（from === to） */}
          {STORY_LINKS.filter((s) => s.from === s.to).map((s) => {
            const [x, y] = anchor.get(s.from)!;
            const color = STORY_KIND_META[s.kind].color;
            const active = activeStory === s.id;
            return (
              <g key={s.id} style={{ cursor: "pointer" }} onClick={() => onStory(s.id)}>
                <circle
                  cx={x}
                  cy={y}
                  r="12"
                  fill="none"
                  stroke={color}
                  strokeWidth="1.6"
                  opacity={active ? 0.9 : 0.35}
                >
                  <animate attributeName="r" values="12;30" dur="2.6s" repeatCount="indefinite" />
                  <animate attributeName="opacity" values=".8;0" dur="2.6s" repeatCount="indefinite" />
                </circle>
              </g>
            );
          })}
          {/* 城市标记（含用户搜索生长出的新城市） */}
          {cities.map((c) => {
            const [x, y] = anchor.get(c.id) || project(c.lng, c.lat);
            const hot = hover === c.id;
            const museums = nodes.filter(
              (n) => n.type === "museum" && (n.city === c.id || n.city === c.name)
            ).length;
            const spots = nodes.filter(
              (n) => n.type === "spot" && (n.city === c.id || n.city === c.name)
            ).length;
            return (
              <g
                key={c.id}
                style={{ cursor: "pointer" }}
                onMouseEnter={() => setHover(c.id)}
                onMouseLeave={() => setHover(null)}
                onClick={() => onCity(c.id)}
              >
                <circle
                  cx={x}
                  cy={y}
                  r={hot ? 18 : 15}
                  fill="url(#cityGrad)"
                  stroke="#fff"
                  strokeWidth="2.5"
                  style={{ transition: "r .2s" }}
                />
                <text
                  x={x}
                  y={y + 5}
                  textAnchor="middle"
                  fontSize="14"
                  fontWeight={700}
                  fill="#fff"
                  fontFamily="var(--serif)"
                >
                  {c.seal}
                </text>
                <text x={x} y={y + 34} textAnchor="middle" fontSize="12.5" fontWeight={700} fill="#1e3670">
                  {c.name}
                </text>
                {hot && (
                  <g pointerEvents="none">
                    <rect
                      x={x - 105}
                      y={y - 78}
                      width="210"
                      height="52"
                      rx="10"
                      fill="rgba(255,255,255,.97)"
                      stroke="rgba(30,54,112,.2)"
                    />
                    <text
                      x={x}
                      y={y - 58}
                      textAnchor="middle"
                      fontSize="11.5"
                      fontWeight={700}
                      fill="#1c2b4a"
                    >
                      {c.tagline}
                    </text>
                    <text x={x} y={y - 40} textAnchor="middle" fontSize="10.5" fill="#5b5f6a">
                      {museums} 座博物馆 · {spots} 处景点 · 点击查看城市图谱
                    </text>
                  </g>
                )}
              </g>
            );
          })}
          {/* 图例 */}
          <g transform={`translate(24,${MAP_H - 96})`}>
            <rect width="168" height="80" rx="10" fill="rgba(255,255,255,.75)" stroke="rgba(43,76,155,.15)" />
            {(Object.keys(STORY_KIND_META) as StoryLink["kind"][]).map((k, i) => (
              <g key={k} transform={`translate(14,${16 + i * 17})`}>
                <line
                  x1="0"
                  y1="0"
                  x2="22"
                  y2="0"
                  stroke={STORY_KIND_META[k].color}
                  strokeWidth="2"
                  strokeDasharray={k === "idea" ? "4 3" : undefined}
                />
                <circle cx="11" cy="0" r="2.4" fill={STORY_KIND_META[k].color} />
                <text x="30" y="3.5" fontSize="10.5" fill="#4a5878">
                  {STORY_KIND_META[k].label}
                </text>
              </g>
            ))}
          </g>
        </svg>
      </div>
      {/* 故事线列表 */}
      <aside className="story-panel">
        <div className="story-head">
          <b>跨城故事线</b>
          <span>自动巡游 · 点击定点</span>
        </div>
        {STORY_LINKS.map((s) => {
          const active = activeStory === s.id;
          const km = STORY_KIND_META[s.kind];
          return (
            <div key={s.id} className={`story-item ${active ? "active" : ""}`} onClick={() => onStory(s.id)}>
              <div className="story-item-head">
                <span
                  className="story-kind"
                  style={{ background: `${km.color}18`, color: km.color, borderColor: `${km.color}55` }}
                >
                  {km.label}
                </span>
                {s.year && <span className="story-year">{s.year}</span>}
              </div>
              <div className="story-title">{s.title}</div>
              {active && <div className="story-text">{s.story}</div>}
            </div>
          );
        })}
      </aside>
    </div>
  );
}

/* ---------------- 力导向图通用渲染 ---------------- */

function ForceGraph({
  nodes,
  edges,
  pos,
  W,
  H,
  focus,
  connected,
  typeFilter,
  relOn,
  onHover,
  onClick,
}: {
  nodes: AtlasNode[];
  edges: AtlasEdge[];
  pos: Record<string, Pt>;
  W: number;
  H: number;
  focus: string | null;
  connected: Set<string> | null;
  typeFilter: NodeType | "all";
  relOn: Record<RelType, boolean>;
  onHover: (id: string | null) => void;
  onClick: (id: string) => void;
}) {
  const hoverNode = focus ? nodes.find((n) => n.id === focus) : null;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet">
      <defs>
        <linearGradient id="cityGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#274690" />
          <stop offset="1" stopColor="#79a6d2" />
        </linearGradient>
      </defs>
      {edges.map((e, i) => {
        const a = pos[e.from];
        const b = pos[e.to];
        if (!a || !b) return null;
        const on = relOn[e.rel];
        const na = nodes.find((n) => n.id === e.from);
        const nb = nodes.find((n) => n.id === e.to);
        const nodeDim = typeFilter !== "all" && !(na?.type === typeFilter || nb?.type === typeFilter);
        const linkDim = connected ? !(e.from === focus || e.to === focus) : false;
        const dim = !on || nodeDim || linkDim;
        const mx = (a.x + b.x) / 2 + (b.y - a.y) * 0.08;
        const my = (a.y + b.y) / 2 - (b.x - a.x) * 0.08;
        return (
          <path
            key={i}
            d={`M${a.x},${a.y} Q${mx},${my} ${b.x},${b.y}`}
            fill="none"
            stroke={REL_META[e.rel].color}
            strokeWidth={linkDim && !dim ? 2 : 1.2}
            opacity={dim ? 0.05 : linkDim ? 0.95 : 0.4}
            strokeDasharray={e.rel === "theme" || e.rel === "person" ? "4 4" : undefined}
          />
        );
      })}
      {nodes.map((n) => (
        <NodeShape
          key={n.id}
          n={n}
          p={pos[n.id]}
          dim={
            (typeFilter !== "all" && n.type !== typeFilter) ||
            (connected ? !(connected.has(n.id) || n.id === focus) : false)
          }
          hot={focus === n.id}
          onHover={onHover}
          onClick={onClick}
        />
      ))}
      {hoverNode && (
        <g pointerEvents="none">
          <rect
            x={Math.min(pos[hoverNode.id].x + 14, W - 250)}
            y={Math.max(pos[hoverNode.id].y - 46, 8)}
            width="238"
            height="44"
            rx="10"
            fill="rgba(255,255,255,.96)"
            stroke="rgba(30,54,112,.2)"
          />
          <text
            x={Math.min(pos[hoverNode.id].x + 26, W - 238)}
            y={Math.max(pos[hoverNode.id].y - 28, 26)}
            fontSize="12"
            fontWeight={700}
            fill="#1c2b4a"
          >
            {hoverNode.name} · {TYPE_META[hoverNode.type].label}
          </text>
          <text
            x={Math.min(pos[hoverNode.id].x + 26, W - 238)}
            y={Math.max(pos[hoverNode.id].y - 12, 42)}
            fontSize="10.5"
            fill="#5b5f6a"
          >
            {hoverNode.desc.slice(0, 30)}
          </text>
        </g>
      )}
    </svg>
  );
}

/* ---------------- 主页面 ---------------- */

type View = { kind: "china" } | { kind: "city"; id: string } | { kind: "global" };

const ALL_RELS: RelType[] = ["located", "houses", "belongs", "route", "theme", "origin", "person"];

export default function AtlasPage() {
  const [view, setView] = useState<View>({ kind: "china" });
  const [activeStory, setActiveStory] = useState(STORY_LINKS[0].id);
  const [dyn, setDyn] = useState<{ nodes: AtlasNode[]; edges: AtlasEdge[] } | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [relOn, setRelOn] = useState<Record<RelType, boolean>>(
    Object.fromEntries(ALL_RELS.map((r) => [r, true])) as Record<RelType, boolean>
  );
  const [typeFilter, setTypeFilter] = useState<NodeType | "all">("all");
  useEffect(() => {
    fetch("/api/atlas/dynamic")
      .then((r) => r.json())
      .then((d) => setDyn({ nodes: d.nodes || [], edges: d.edges || [] }))
      .catch(() => {});
  }, []);

  const atlas = useMemo(() => mergeAtlas(dyn || undefined), [dyn]);
  const globalPos = useMemo(() => layoutGlobal(atlas.nodes, atlas.edges), [atlas]);
  // 城市子图布局（view/atlas 的纯派生值，useMemo 即可，不进 state）
  const cityPos = useMemo<Record<string, Pt> | null>(
    () => (view.kind === "city" ? layoutCity(view.id, atlas.nodes, atlas.edges) : null),
    [view, atlas]
  );
  const cityList = useMemo(() => {
    const dynCities = atlas.nodes
      .filter((n) => n.type === "city" && !CITIES.some((c) => c.id === n.id))
      .map((n) => ({
        id: n.id,
        name: n.name,
        lng: n.lng || 116,
        lat: n.lat || 35,
        seal: n.name[0],
        cls: "",
        tagline: n.desc,
        season: "用户搜索带出的城市",
      }));
    return [...CITIES, ...dynCities];
  }, [atlas]);

  // 故事线自动巡游
  useEffect(() => {
    if (view.kind !== "china") return;
    const t = setInterval(() => {
      setActiveStory((cur) => {
        const i = STORY_LINKS.findIndex((s) => s.id === cur);
        return STORY_LINKS[(i + 1) % STORY_LINKS.length].id;
      });
    }, 4500);
    return () => clearInterval(t);
  }, [view.kind]);

  // 城市子图布局：见上方 cityPos useMemo

  const adj = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const e of atlas.edges) {
      if (!m.has(e.from)) m.set(e.from, new Set());
      if (!m.has(e.to)) m.set(e.to, new Set());
      m.get(e.from)!.add(e.to);
      m.get(e.to)!.add(e.from);
    }
    return m;
  }, [atlas]);

  const focus = hover || selected;
  const connected = focus ? adj.get(focus) || new Set<string>() : null;

  const cityInfo = view.kind === "city" ? cityList.find((c) => c.id === view.id) : null;
  const sub = view.kind === "city" ? citySubgraph(view.id, atlas.nodes, atlas.edges) : null;

  return (
    <div className="atlas-wrap">
      <div className="atlas-bar">
        <div className="atlas-title-row">
          {view.kind === "city" ? (
            <button className="back-btn" onClick={() => setView({ kind: "china" })}>
              ← 全国地图
            </button>
          ) : (
            <div className="page-title" style={{ marginBottom: 0 }}>
              <h2>🗺️ 地图图谱</h2>
              <span className="atlas-stats">
                {atlas.nodes.length} 节点 · {atlas.edges.length} 关系 · {STORY_LINKS.length} 故事线
              </span>
            </div>
          )}
          <div className="view-tabs">
            <button
              className={`view-tab ${view.kind === "china" ? "on" : ""}`}
              onClick={() => setView({ kind: "china" })}
            >
              全国地图
            </button>
            <button
              className={`view-tab ${view.kind === "global" ? "on" : ""}`}
              onClick={() => setView({ kind: "global" })}
            >
              全局图谱
            </button>
          </div>
        </div>
        {view.kind === "city" && cityInfo && (
          <div className={`city-head ${cityInfo.cls}`}>
            <span className="seal big">{cityInfo.seal}</span>
            <div>
              <div className="city-head-name">
                {cityInfo.name} <span className="city-head-tag">{cityInfo.tagline}</span>
              </div>
              <div className="city-head-sub">
                {cityInfo.season} · {sub!.nodes.filter((n) => n.type === "museum").length} 馆 ·{" "}
                {sub!.nodes.filter((n) => n.type === "spot").length} 景 ·{" "}
                {sub!.nodes.filter((n) => n.type === "relic").length} 宝
              </div>
            </div>
          </div>
        )}
        {view.kind !== "china" && (
          <div className="atlas-filters">
            {ALL_RELS.map((r) => (
              <button
                key={r}
                className={`rel-chip ${relOn[r] ? "on" : ""}`}
                style={{ ["--rc" as string]: REL_META[r].color }}
                onClick={() => setRelOn((v) => ({ ...v, [r]: !v[r] }))}
              >
                <i />
                {REL_META[r].label}
              </button>
            ))}
            <span className="atlas-sep" />
            {(["all", "city", "museum", "spot", "relic", "theme", "figure"] as const).map((t) => (
              <button
                key={t}
                className={`type-chip ${typeFilter === t ? "on" : ""}`}
                onClick={() => setTypeFilter(t)}
              >
                {t === "all" ? "全部" : TYPE_META[t].label}
              </button>
            ))}
          </div>
        )}
      </div>

      {view.kind === "china" && (
        <ChinaMap
          cities={cityList}
          nodes={atlas.nodes}
          activeStory={activeStory}
          onStory={setActiveStory}
          onCity={(id) => {
            setSelected(null);
            setView({ kind: "city", id });
          }}
        />
      )}

      {view.kind === "global" && (
        <div className="atlas-body">
          <div className="atlas-canvas">
            <ForceGraph
              nodes={atlas.nodes}
              edges={atlas.edges}
              pos={globalPos}
              W={GW}
              H={GH}
              focus={focus}
              connected={connected}
              typeFilter={typeFilter}
              relOn={relOn}
              onHover={setHover}
              onClick={setSelected}
            />
          </div>
          {selected && (
            <NodePanel
              id={selected}
              nodes={atlas.nodes}
              edges={atlas.edges}
              onClose={() => setSelected(null)}
              onSelect={setSelected}
              relOn={relOn}
            />
          )}
        </div>
      )}

      {view.kind === "city" && cityInfo && cityPos && sub && (
        <div className="atlas-body">
          <div className={`atlas-canvas city-canvas ${cityInfo.cls}`}>
            <ForceGraph
              nodes={sub.nodes}
              edges={sub.edges}
              pos={cityPos}
              W={CW}
              H={CH}
              focus={focus}
              connected={connected}
              typeFilter={typeFilter}
              relOn={relOn}
              onHover={setHover}
              onClick={setSelected}
            />
          </div>
          {selected && (
            <NodePanel
              id={selected}
              nodes={atlas.nodes}
              edges={atlas.edges}
              onClose={() => setSelected(null)}
              onSelect={setSelected}
              relOn={relOn}
            />
          )}
        </div>
      )}
    </div>
  );
}
