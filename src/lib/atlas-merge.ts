import { ATLAS_EDGES, ATLAS_NODES, type AtlasEdge, type AtlasNode } from "./atlas-data";

/**
 * 静态 + 动态图谱合并（纯函数，客户端安全）。
 * 动态节点来自 atlas_nodes/atlas_edges 表（用户搜索生长出来的），
 * 这里只负责与静态数据合并去重，不触碰数据库 —— 因此可被 "use client" 页面引用。
 */
export function mergeAtlas(dyn?: { nodes: AtlasNode[]; edges: AtlasEdge[] }): {
  nodes: AtlasNode[];
  edges: AtlasEdge[];
} {
  const nodes = [...ATLAS_NODES];
  const edges = [...ATLAS_EDGES];
  const ids = new Set(nodes.map((n) => n.id));
  const ekeys = new Set(edges.map((e) => `${e.from}|${e.to}|${e.rel}`));
  for (const n of dyn?.nodes || []) {
    if (!ids.has(n.id)) {
      ids.add(n.id);
      nodes.push(n);
    }
  }
  for (const e of dyn?.edges || []) {
    const k = `${e.from}|${e.to}|${e.rel}`;
    if (!ekeys.has(k) && ids.has(e.from) && ids.has(e.to)) {
      ekeys.add(k);
      edges.push(e);
    }
  }
  return { nodes, edges };
}
