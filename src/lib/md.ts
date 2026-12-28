/**
 * Markdown 残留净化：把模型偶发输出的 Markdown 行分类成可安全渲染的形态。
 * 纯函数，与 React 渲染解耦，便于单测。
 */

export type MdLine =
  | { kind: "gap" }
  | { kind: "skip" }
  | { kind: "head" | "quote" | "bullet" | "p"; text: string }
  | { kind: "num"; text: string; marker: string }
  | { kind: "table"; cells: string[] };

/** 对单行（已 trimEnd）分类 */
export function mdLine(raw: string): MdLine {
  const ln = raw.trimEnd();
  if (!ln.trim()) return { kind: "gap" };
  // 分隔线（---、***、———）→ 空行
  if (/^[-—*·]{3,}$/.test(ln.trim())) return { kind: "gap" };
  // 表格分隔行（|:--|:--|）→ 丢弃
  if (/^[\s|:-]+$/.test(ln) && ln.includes("|")) return { kind: "skip" };
  if (ln.startsWith("|")) {
    const cells = ln
      .replace(/^\||\|$/g, "")
      .split("|")
      .map((c) => c.trim())
      .filter(Boolean);
    return { kind: "table", cells };
  }
  if (ln.startsWith(">")) return { kind: "quote", text: ln.replace(/^>\s?/, "") };
  const bullet = ln.match(/^\s*[-·•]\s+(.*)/);
  if (bullet) return { kind: "bullet", text: bullet[1] };
  const num = ln.match(/^\s*(\d+)[.、．]\s*(.*)/);
  if (num) return { kind: "num", text: num[2], marker: num[1] };
  const head = ln.match(/^#{1,4}\s+(.*)/);
  if (head) return { kind: "head", text: head[1] };
  return { kind: "p", text: ln };
}
