#!/usr/bin/env node
// recurl.mjs — 对图文不符的 key 重新搜索候选图，HEAD 校验后生成候选对照页 public/cands.html
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT_DIR = dirname(fileURLToPath(import.meta.url));
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const TARGETS = [
  ['guobo', ['中国国家博物馆 外观 全景', '国博 北京 长安街 建筑']],
  ['xiangbo', ['湖南博物院 建筑 外观', '湖南省博物馆 展厅 马王堆']],
  ['suyi', ['素纱襌衣 文物', '马王堆汉墓 素纱单衣']],
  ['bohua', ['马王堆 T形帛画', '西汉 T型帛画 非衣']],
  ['xiangnang', ['葡萄花鸟纹银香囊', '法门寺 银香囊 唐代']],
  ['mise', ['秘色瓷莲花碗', '法门寺 秘色瓷 碗']],
  ['baochuang', ['真珠舍利宝幢', '苏州 真珠舍利宝幢 文物']],
  ['dakeding', ['大克鼎 西周 青铜器', '大克鼎 上海博物馆']],
  ['qingming', ['清明上河图 原画', '清明上河图 张择端 全卷']],
  ['dayanta', ['大雁塔 西安', '大慈恩寺 大雁塔']],
  ['zhuozheng', ['拙政园 风景', '苏州 拙政园 园林']],
  ['pingjiang', ['苏州 平江路 水巷', '平江路 历史街区']],
  ['shuangta', ['苏州 双塔 古塔', '苏州 双塔市集']],
  ['taiping', ['长沙 太平老街', '太平街 长沙 夜景']],
  ['m50', ['上海 M50 创意园', 'M50 苏州河 艺术区']],
];

const LABEL = {
  guobo: '中国国家博物馆', xiangbo: '湖南博物院', suyi: '素纱襌衣', bohua: '马王堆T形帛画',
  xiangnang: '葡萄花鸟纹银香囊', mise: '秘色瓷莲花碗', baochuang: '真珠舍利宝幢',
  dakeding: '大克鼎', qingming: '清明上河图', dayanta: '大雁塔', zhuozheng: '拙政园',
  pingjiang: '平江路', shuangta: '苏州双塔', taiping: '长沙太平老街', m50: 'M50艺术区',
};

const GENERIC_MARKERS = ['6b7cf911dc59bab5', 'p4o5ijvhfxsabuqfiv9i', '50770/1381'];
const REJECTED_HOSTS = ['699pic', 'visioncn', 'photochina', 'baimiao', 'gaotu', 'qiantu', 'sheun', '58pic', 'zcool', 'shetu66', 'tukuppt', 'redocn', 'alicdn'];

function hostnameOf(u) {
  try { return new URL(u).hostname.toLowerCase(); } catch { return ''; }
}
function hasImageExt(u) {
  try { return /\.(jpe?g|png)$/i.test(new URL(u).pathname); } catch { return false; }
}
async function headOk(u) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(u, { method: 'HEAD', headers: { 'User-Agent': UA }, redirect: 'follow', signal: ctrl.signal });
    if (res.status !== 200) return false;
    return (res.headers.get('content-type') || '').toLowerCase().startsWith('image/');
  } catch { return false; } finally { clearTimeout(timer); }
}
async function searchCandidates(query) {
  const url = 'https://www.bing.com/images/search?q=' + encodeURIComponent(query) + '&form=HDRSC2';
  const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow' });
  if (!res.ok) return [];
  const html = await res.text();
  const out = [];
  const seen = new Set();
  for (const re of [/&quot;murl&quot;:&quot;(https?:[^&]+)&quot;/g, /"murl":"(https?:[^"]+)"/g]) {
    let m;
    while ((m = re.exec(html)) !== null && out.length < 12) {
      if (!seen.has(m[1])) { seen.add(m[1]); out.push(m[1]); }
    }
    if (out.length >= 12) break;
  }
  return out;
}

const results = {};
for (const [key, queries] of TARGETS) {
  const cands = [];
  for (const q of queries) {
    let cs;
    try { cs = await searchCandidates(q); } catch { cs = []; }
    if (!cs.length || cs.some((u) => GENERIC_MARKERS.some((mk) => u.includes(mk)))) { await sleep(300); continue; }
    for (const u of cs) {
      const h = hostnameOf(u);
      if (!h || REJECTED_HOSTS.some((b) => h.includes(b))) continue;
      if (!hasImageExt(u)) continue;
      if (cands.some((c) => c.url === u)) continue;
      if (cands.length >= 8) break;
      cands.push({ url: u, query: q });
    }
    await sleep(300);
    if (cands.length >= 6) break;
  }
  // HEAD 校验前 6 个
  const verified = [];
  for (const c of cands.slice(0, 6)) {
    const variants = c.url.startsWith('http://') ? ['https://' + c.url.slice(7), c.url] : [c.url];
    for (const v of variants) {
      if (await headOk(v)) { verified.push({ ...c, url: v }); break; }
      await sleep(120);
    }
    if (verified.length >= 4) break;
  }
  results[key] = verified;
  console.log(`[${key}] verified ${verified.length}`);
  await sleep(200);
}

const esc = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>候选图审计</title>
<style>
body{font-family:system-ui,sans-serif;background:#14161a;color:#e8e8e8;margin:0;padding:20px}
h2{color:#ffd479;font-size:16px;margin:26px 0 8px}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}
figure{margin:0;background:#1f2329;border-radius:10px;padding:8px}
figure b{color:#7ee2a8;font-size:13px}
img{width:100%;height:170px;object-fit:cover;display:block;border-radius:6px;background:#000;margin-top:4px}
figcaption{font-size:10px;color:#9aa0a6;margin-top:4px;word-break:break-all}
</style></head><body>
${Object.entries(results).map(([key, list]) => `<h2>${key} · ${LABEL[key]}（${list.length} 个候选）</h2><div class="grid">${list
  .map((c, i) => `<figure><b>#${i}</b><img src="${esc(c.url)}" referrerpolicy="no-referrer" loading="lazy"><figcaption>${esc(c.url)}</figcaption></figure>`)
  .join('')}</div>`).join('\n')}
</body></html>`;
writeFileSync(join(OUT_DIR, '..', 'public', 'cands.html'), html, 'utf8');
writeFileSync(join(OUT_DIR, 'recurl-out.json'), JSON.stringify(results, null, 2), 'utf8');
console.log('wrote public/cands.html + scripts/recurl-out.json');
