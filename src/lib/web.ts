/**
 * 轻量联网检索：Bing 网页抓取（无 API Key、无 SDK），失败降级百度。
 * 失败时静默返回空数组，不阻塞主流程；成败与健康度写入结构化日志。
 */
import { logEvent } from "./log";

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

export function decode(s: string): string {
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

export function stripTags(s: string): string {
  return s.replace(/<[^>]*>/g, "");
}

/** 各检索源健康度（尝试/成功次数），供 /api/health 观察 */
const sourceHealth = new Map<string, { tries: number; oks: number }>();
export function webHealth(): Record<string, { tries: number; oks: number }> {
  return Object.fromEntries(sourceHealth);
}
function noteHealth(source: string, ok: boolean): void {
  const h = sourceHealth.get(source) || { tries: 0, oks: 0 };
  h.tries++;
  if (ok) h.oks++;
  sourceHealth.set(source, h);
}

/** 搜索一页结果；主源 Bing，失败/无结果降级到百度；全部失败返回 [] */
export async function searchWeb(query: string, n = 5): Promise<WebResult[]> {
  const bing = await searchWebBing(query, n);
  if (bing.length) return bing;
  return searchWebBaidu(query, n);
}

async function fetchHtml(url: string, headers: Record<string, string>, ms = 9_000): Promise<string | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { headers, signal: ctrl.signal });
    if (!r.ok) return null;
    return await r.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function searchWebBing(query: string, n: number): Promise<WebResult[]> {
  const t0 = Date.now();
  const html = await fetchHtml(`https://cn.bing.com/search?q=${encodeURIComponent(query)}&setlang=zh-CN`, {
    "User-Agent": UA,
    "Accept-Language": "zh-CN,zh;q=0.9",
  });
  const out: WebResult[] = [];
  if (html) {
    for (const block of html.split(/<li class="b_algo/).slice(1)) {
      if (out.length >= n) break;
      const a = block.match(/<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/s);
      if (!a) continue;
      const p = block.match(/<p[^>]*>(.*?)<\/p>/s);
      const title = decode(stripTags(a[2])).trim();
      const snippet = p ? decode(stripTags(p[1])).trim().replace(/\s+/g, " ").slice(0, 160) : "";
      if (title && !/^https?:\/\//.test(title)) out.push({ title, snippet, url: a[1] });
    }
  }
  noteHealth("bing", out.length > 0);
  logEvent(
    "search_web",
    { source: "bing", n: out.length, ms: Date.now() - t0 },
    out.length ? "info" : "warn"
  );
  return out;
}

/** 降级源：百度网页搜索（h3>a 通用抽取，反爬时返回 []） */
async function searchWebBaidu(query: string, n: number): Promise<WebResult[]> {
  const t0 = Date.now();
  const html = await fetchHtml(`https://www.baidu.com/s?wd=${encodeURIComponent(query)}&rn=${n * 3}`, {
    "User-Agent": UA,
    "Accept-Language": "zh-CN,zh;q=0.9",
  });
  const out: WebResult[] = [];
  if (html) {
    const re = /<h3[^>]*>\s*(?:<a[^>]*href="([^"]+)"[^>]*>)?(.*?)<\/a>\s*<\/h3>/gs;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) && out.length < n) {
      const title = decode(stripTags(m[2])).trim();
      if (!title || title.length < 4) continue;
      if (/^(百度|登录|反馈|帮助|设置)/.test(title)) continue;
      out.push({ title: title.slice(0, 60), snippet: "", url: m[1] || "" });
    }
  }
  noteHealth("baidu_web", out.length > 0);
  logEvent(
    "search_web",
    { source: "baidu_web", n: out.length, ms: Date.now() - t0 },
    out.length ? "info" : "warn"
  );
  return out;
}
/** 图片检索：百度图片接口（无需 Key；失败返回 []） */
export async function searchImages(word: string, n = 4): Promise<ImageResult[]> {
  const t0 = Date.now();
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
        title = decodeURIComponent(String(o.fromPageTitleEnc || ""))
          .replace(/<[^>]*>/g, "")
          .trim()
          .slice(0, 40);
      } catch {
        title = "";
      }
      if (out.some((x) => x.url === url)) continue;
      out.push({ url, title });
    }
    noteHealth("baidu_img", out.length > 0);
    logEvent("search_images", { n: out.length, ms: Date.now() - t0 }, out.length ? "info" : "warn");
    return out;
  } catch {
    noteHealth("baidu_img", false);
    logEvent("search_images", { n: 0, ms: Date.now() - t0, err: "fetch/json 失败" }, "warn");
    return [];
  } finally {
    clearTimeout(timer);
  }
}
