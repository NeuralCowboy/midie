#!/usr/bin/env node
// recurl3.mjs — 百度图搜(acjson)为主 + Bing 结果卡片为辅，按标题相关性过滤后收集候选图。
// 输出: scripts/recurl3-out.json + public/cands3.html
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT_DIR = dirname(fileURLToPath(import.meta.url));
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// key: { label, queries, must: 标题必须命中的正则 }
const TARGETS = [
  { key: 'guobo', label: '中国国家博物馆', queries: ['中国国家博物馆 外观', '国博 长安街'], must: /国家博物馆|国博/i },
  { key: 'xiangbo', label: '湖南博物院', queries: ['湖南博物院 外观', '湖南博物院 展厅'], must: /湖南博物|湖南省博/ },
  { key: 'suyi', label: '素纱襌衣', queries: ['素纱襌衣 马王堆', '马王堆 素纱单衣 文物'], must: /素纱|襌衣|禅衣|单衣/ },
  { key: 'bohua', label: '马王堆T形帛画', queries: ['马王堆 T形帛画', '马王堆汉墓 帛画'], must: /帛画|马王堆/ },
  { key: 'xiangnang', label: '葡萄花鸟纹银香囊', queries: ['葡萄花鸟纹银香囊', '法门寺 银香囊'], must: /香囊/ },
  { key: 'mise', label: '秘色瓷莲花碗', queries: ['秘色瓷莲花碗', '法门寺 秘色瓷'], must: /秘色/ },
  { key: 'baochuang', label: '真珠舍利宝幢', queries: ['真珠舍利宝幢', '苏州 真珠舍利宝幢 瑞光寺'], must: /宝幢|舍利/ },
  { key: 'dakeding', label: '大克鼎', queries: ['大克鼎 青铜器', '大克鼎 上海博物馆'], must: /克鼎/ },
  { key: 'qingming', label: '清明上河图', queries: ['清明上河图 原画 张择端', '清明上河图 故宫'], must: /清明上河/ },
  { key: 'dayanta', label: '大雁塔', queries: ['大雁塔 西安', '大慈恩寺 大雁塔'], must: /大雁塔/ },
  { key: 'zhuozheng', label: '拙政园', queries: ['拙政园 风景', '苏州 拙政园'], must: /拙政园/ },
  { key: 'pingjiang', label: '平江路', queries: ['苏州 平江路', '平江路 历史街区'], must: /平江/ },
  { key: 'shuangta', label: '苏州双塔', queries: ['苏州 双塔 古塔', '苏州双塔 罗汉院'], must: /双塔/ },
  { key: 'taiping', label: '长沙太平老街', queries: ['长沙 太平老街', '太平街 长沙'], must: /太平街/ },
  { key: 'm50', label: 'M50艺术区', queries: ['上海 M50 艺术区', 'M50 莫干山路 苏州河'], must: /M50|m50|莫干山/i },
];

const BAD_HOST = /699pic|visioncn|photochina|baimiao|gaotu|qiantu|sheun|58pic|zcool|shetu66|tukuppt|redocn|alicdn|wikimedia|wikipedia/;
const BAD_TITLE = /地图|map|logo|标志|表情包|壁纸|头像|识字|字帖|课件|PPT|ppt/i;

function okUrl(u) {
  try {
    const h = new URL(u).hostname.toLowerCase();
    if (BAD_HOST.test(h)) return false;
    return /^https?:/.test(u);
  } catch { return false; }
}

async function headOk(u) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(u, { method: 'HEAD', headers: { 'User-Agent': UA }, redirect: 'follow', signal: ctrl.signal });
    if (res.status === 200) return (res.headers.get('content-type') || '').toLowerCase().startsWith('image/');
    return false;
  } catch { return false; } finally { clearTimeout(timer); }
}

async function baidu(word) {
  const u = 'https://image.baidu.com/search/acjson?tn=resultjson_com&ipn=rj&word=' + encodeURIComponent(word) + '&pn=0&rn=12';
  const r = await fetch(u, { headers: { 'User-Agent': UA, Referer: 'https://image.baidu.com/' } });
  if (!r.ok) return [];
  const t = await r.text();
  let j;
  try { j = JSON.parse(t); }
  catch { try { j = JSON.parse(t.replace(/^[\w$]+ = /, '').replace(/;\s*$/, '')); } catch { return []; } }
  return (j.data || [])
    .filter((x) => x && (x.hoverURL || x.middleURL || x.thumbURL))
    .map((x) => ({
      url: x.hoverURL || x.middleURL || x.thumbURL,
      title: String(x.fromPageTitleEnc || x.fromPageTitle || ''),
      site: String(x.fromURLHost || ''),
    }));
}

async function bing(word) {
  const r = await fetch('https://www.bing.com/images/search?q=' + encodeURIComponent(word) + '&form=HDRSC2', { headers: { 'User-Agent': UA } });
  if (!r.ok) return [];
  const html = await r.text();
  const cards = html.match(/m="\{[^"]*\}"/g) || [];
  const out = [];
  for (const c of cards) {
    try {
      const o = JSON.parse(c.slice(3, -1).replaceAll('&quot;', '"').replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>'));
      if (o.murl) out.push({ url: o.murl, title: String(o.t || ''), site: String((() => { try { return new URL(o.purl).hostname; } catch { return ''; } })()) });
    } catch { /* skip card */ }
    if (out.length >= 12) break;
  }
  return out;
}

const results = {};
for (const t of TARGETS) {
  const seen = new Set();
  const cands = [];
  for (const q of t.queries) {
    let items = [];
    try { items = await baidu(q); } catch { items = []; }
    if (items.length < 4) {
      try { items = items.concat(await bing(q)); } catch { /* ignore */ }
    }
    for (const it of items) {
      if (!it.title || !t.must.test(it.title)) continue;
      if (BAD_TITLE.test(it.title)) continue;
      if (!okUrl(it.url) || seen.has(it.url)) continue;
      seen.add(it.url);
      cands.push(it);
      if (cands.length >= 5) break;
    }
    await sleep(400);
    if (cands.length >= 4) break;
  }
  const verified = [];
  for (const c of cands) {
    if (await headOk(c.url)) verified.push(c);
    if (verified.length >= 3) break;
    await sleep(120);
  }
  results[t.key] = { label: t.label, cands: verified };
  console.log(`[${t.key}] ${t.label}: ${verified.length} verified`);
}

const esc = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>候选图审计 v3</title>
<style>
body{font-family:system-ui,sans-serif;background:#14161a;color:#e8e8e8;margin:0;padding:20px}
h2{color:#ffd479;font-size:16px;margin:26px 0 8px}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
figure{margin:0;background:#1f2329;border-radius:10px;padding:8px}
figure b{color:#7ee2a8;font-size:13px}
img{width:100%;height:200px;object-fit:cover;display:block;border-radius:6px;background:#000;margin-top:4px}
figcaption{font-size:10px;color:#9aa0a6;margin-top:4px;word-break:break-all}
</style></head><body>
${Object.entries(results).map(([key, { label, cands }]) => `<h2>${key} · ${label}（${cands.length} 个候选）</h2><div class="grid">${cands
  .map((c, i) => `<figure><b>#${i}</b><img src="${esc(c.url)}" referrerpolicy="no-referrer" loading="lazy"><figcaption>${esc(c.title)} · ${esc(c.site)}<br>${esc(c.url)}</figcaption></figure>`).join('')}</div>`).join('\n')}
</body></html>`;
writeFileSync(join(OUT_DIR, '..', 'public', 'cands3.html'), html, 'utf8');
writeFileSync(join(OUT_DIR, 'recurl3-out.json'), JSON.stringify(results, null, 2), 'utf8');
console.log('wrote public/cands3.html + scripts/recurl3-out.json');