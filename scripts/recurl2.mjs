#!/usr/bin/env node
// recurl2.mjs — 用 Wikimedia Commons API 重新收集图文不符 key 的候选图。
// Bing 图搜对这些词条返回地图/表情包/无关内容，Commons 是真图且 URL 稳定。
// 输出: scripts/recurl2-out.json + public/cands2.html（人工目选对照页）
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT_DIR = dirname(fileURLToPath(import.meta.url));
const UA = 'MiDieImageCuration/1.0 (contact: dev@midie.local)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 每个 key: [label, [commons 搜索词...]]  中英混排（Commons 两种索引都有）
const TARGETS = [
  ['guobo', '中国国家博物馆', ['National Museum of China building', '国家博物館 長安街']],
  ['xiangbo', '湖南博物院', ['Hunan Museum', '湖南博物院 馬王堆']],
  ['suyi', '素纱襌衣', ['Mawangdui plain gauze gown', '素纱襌衣', 'plain gauze robe Han']],
  ['bohua', '马王堆T形帛画', ['Mawangdui funerary banner', '馬王堆 帛畫', 'T-shaped banner Han dynasty']],
  ['xiangnang', '葡萄花鸟纹银香囊', ['silver sachet Tang dynasty', 'Famen Temple silver', '銀香囊']],
  ['mise', '秘色瓷莲花碗', ['Mi color porcelain Famen Temple', '秘色瓷', 'secret colour porcelain Tang']],
  ['baochuang', '真珠舍利宝幢', ['Zhenzhu sheli baochuang', '真珠舍利宝幢', 'pearl sarira banner Song']],
  ['dakeding', '大克鼎', ['Da Ke ding', '大克鼎']],
  ['qingming', '清明上河图', ['Along the River During the Qingming Festival', '清明上河図']],
  ['dayanta', '大雁塔', ['Giant Wild Goose Pagoda', '大雁塔']],
  ['zhuozheng', '拙政园', ['Humble Administrator\'s Garden', '拙政園']],
  ['pingjiang', '平江路', ['Pingjiang Road Suzhou', '平江路']],
  ['shuangta', '苏州双塔', ['Shuangta Suzhou', 'Suzhou twin pagodas', '蘇州双塔']],
  ['taiping', '长沙太平老街', ['Taiping Old Street Changsha', '太平老街 長沙', 'Changsha old street']],
  ['m50', 'M50艺术区', ['M50 Suzhou Creek Shanghai', 'M50 art district', '莫干山路 艺术']],
];

const BAD_TITLE = /(^|\b)(map|maps|logo|logos|coat of arms|chart|diagram|plan|floor|sketch|seal|stamp|poster|banknote|coin|portrait of|flag|icon|diagram|screenshot|scan|title|cover|page \d|plate \d|fig\.? ?\d|tab\.)/i;

async function commonsSearch(q) {
  const url = 'https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({
    action: 'query', generator: 'search', gsrsearch: q, gsrnamespace: '6', gsrlimit: '12',
    prop: 'imageinfo', iiprop: 'url|mime|size', iiurlwidth: '1200', format: 'json',
  });
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) return [];
  const data = await res.json();
  const pages = data?.query?.pages;
  if (!pages) return [];
  return Object.values(pages)
    .filter((p) => p.imageinfo && p.imageinfo[0])
    .map((p) => {
      const ii = p.imageinfo[0];
      return {
        title: (p.title || '').replace(/^File:/, ''),
        url: ii.thumburl || ii.url,
        mime: ii.mime,
        w: ii.width, h: ii.height,
      };
    })
    .filter((f) => ['image/jpeg', 'image/png'].includes(f.mime))
    .filter((f) => f.w >= 500 && f.h >= 350)
    .filter((f) => !BAD_TITLE.test(f.title));
}

const results = {};
for (const [key, label, queries] of TARGETS) {
  const seen = new Set();
  const cands = [];
  for (const q of queries) {
    let files;
    try { files = await commonsSearch(q); } catch { files = []; }
    for (const f of files) {
      if (seen.has(f.url)) continue;
      seen.add(f.url);
      cands.push({ ...f, query: q });
      if (cands.length >= 6) break;
    }
    await sleep(150);
    if (cands.length >= 4) break;
  }
  results[key] = { label, cands: cands.slice(0, 4) };
  console.log(`[${key}] ${label}: ${Math.min(cands.length, 4)} candidates`);
}

const esc = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>候选图审计 v2 (Commons)</title>
<style>
body{font-family:system-ui,sans-serif;background:#14161a;color:#e8e8e8;margin:0;padding:20px}
h2{color:#ffd479;font-size:16px;margin:26px 0 8px}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}
figure{margin:0;background:#1f2329;border-radius:10px;padding:8px}
figure b{color:#7ee2a8;font-size:13px}
img{width:100%;height:180px;object-fit:cover;display:block;border-radius:6px;background:#000;margin-top:4px}
figcaption{font-size:10px;color:#9aa0a6;margin-top:4px;word-break:break-all}
</style></head><body>
${Object.entries(results).map(([key, { label, cands }]) => `<h2>${key} · ${label}（${cands.length} 个候选）</h2><div class="grid">${cands
  .map((c, i) => `<figure><b>#${i} ${esc(c.title)}</b><img src="${esc(c.url)}" loading="lazy"><figcaption>${esc(c.url)}</figcaption></figure>`).join('')}</div>`).join('\n')}
</body></html>`;
writeFileSync(join(OUT_DIR, '..', 'public', 'cands2.html'), html, 'utf8');
writeFileSync(join(OUT_DIR, 'recurl2-out.json'), JSON.stringify(results, null, 2), 'utf8');
console.log('wrote public/cands2.html + scripts/recurl2-out.json');