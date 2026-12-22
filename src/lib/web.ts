/**
 * 轻量联网检索：Bing 网页抓取（无 API Key、无 SDK）。
 * 失败时静默返回空数组，不阻塞主流程。
 */

export interface WebResult {
  title: string;
  snippet: string;
  url: string;
}

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

function decode(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&ensp?;|&emsp?;|&thinsp;/g, " ")
    .replace(/&middot;/g, "·")
    .replace(/&nbsp;/g, " ");
}

function stripTags(s: string): string {
  return s.replace(/<[^>]*>/g, "");
}

/** 搜索一页结果；网络不可用/被反爬时返回 [] */
export async function searchWeb(query: string, n = 5): Promise<WebResult[]> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9_000);
  try {
    const r = await fetch(`https://cn.bing.com/search?q=${encodeURIComponent(query)}&setlang=zh-CN`, {
      headers: { "User-Agent": UA, "Accept-Language": "zh-CN,zh;q=0.9" },
      signal: ctrl.signal,
    });
    if (!r.ok) return [];
    const html = await r.text();
    const out: WebResult[] = [];
    for (const block of html.split(/<li class="b_algo/).slice(1)) {
      if (out.length >= n) break;
      const a = block.match(/<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/s);
      if (!a) continue;
      const p = block.match(/<p[^>]*>(.*?)<\/p>/s);
      const title = decode(stripTags(a[2])).trim();
      const snippet = p ? decode(stripTags(p[1])).trim().replace(/\s+/g, " ").slice(0, 160) : "";
      if (title && !/^https?:\/\//.test(title)) out.push({ title, snippet, url: a[1] });
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}