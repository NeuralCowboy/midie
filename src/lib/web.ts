/**
 * 轻量联网检索：Bing 网页抓取（无 API Key、无 SDK）。
 * 失败时静默返回空数组，不阻塞主流程。
 */

export interface WebResult {
  title: string;
  snippet: string;
  url: string;
}

export interface ImageResult {
  url: string;
  title: string;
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
/** 图片检索：百度图片接口（无需 Key；失败返回 []） */
export async function searchImages(word: string, n = 4): Promise<ImageResult[]> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9_000);
  try {
    const r = await fetch(
      `https://image.baidu.com/search/acjson?tn=resultjson_com&ipn=rj&word=${encodeURIComponent(word)}&pn=0&rn=${n * 3}`,
      {
        headers: { "User-Agent": UA, Referer: "https://image.baidu.com/", Accept: "application/json" },
        signal: ctrl.signal,
      }
    );
    if (!r.ok) return [];
    const j = JSON.parse(await r.text()) as { data?: unknown[] };
    const out: ImageResult[] = [];
    for (const item of j.data || []) {
      if (out.length >= n) break;
      if (!item || typeof item !== "object") continue;
      const o = item as Record<string, unknown>;
      const url = String(o.thumbURL || o.hoverURL || o.middleURL || "");
      if (!/^https?:\/\//.test(url)) continue;
      let title = "";
      try {
        title = decodeURIComponent(String(o.fromPageTitleEnc || "")).replace(/<[^>]*>/g, "").trim().slice(0, 40);
      } catch {
        title = "";
      }
      if (out.some((x) => x.url === url)) continue;
      out.push({ url, title });
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}
