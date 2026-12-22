#!/usr/bin/env node
// curate-images.mjs — build images.json: key -> verified direct image URL (jpg/png)
// for real photos of Chinese landmarks.
//
// Strategy (in order, per key):
//   1. CURATED map below: best URLs observed during live Bing curation runs. Each is
//      RE-VERIFIED at runtime with the same HEAD check (200 + image/* + jpg/png ext).
//      This keeps the dataset deterministic despite Bing serving unstable/generic
//      result sets between runs.
//   2. Live Bing Images search fallback (only if a curated URL is dead/invalid, or the
//      key has no curated entry): query bing.com/images/search, extract murl candidates,
//      reject watermarked-stock hosts, rank by host priority, HEAD-verify. Bing sometimes
//      serves a GENERIC fallback page for weak queries (marker URLs below) — detected and
//      retried with per-key alternate queries.
//
// Outputs (idempotent, overwritten each run):
//   images.json        { key: url|null, ... }
//   contact-sheet.html grid of non-null images with key captions for human review.

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT_DIR = dirname(fileURLToPath(import.meta.url));
const IMAGES_JSON = join(OUT_DIR, 'images.json');
const SHEET_HTML = join(OUT_DIR, 'contact-sheet.html');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';
const HEAD_TIMEOUT_MS = 8000;
const QUERY_GAP_MS = 300;   // gap between search queries
const HEAD_GAP_MS = 150;    // small gap between HEAD attempts
const MAX_CANDIDATES = 10;

// key: [primary query, ...alternate queries used only if the primary returns a
// generic/empty result set]. Order preserved in output.
const QUERIES = [
  ['gugong', '故宫博物院 午门'],
  ['guobo', '中国国家博物馆 外观'],
  ['shanli', '陕西历史博物馆'],
  ['subo', '苏州博物馆 贝聿铭 建筑'],
  ['xiangbo', '湖南博物院 马王堆'],
  ['shangbo', '上海博物馆 人民广场', '上海博物馆'],
  ['houmuwu', '后母戊鼎'],
  ['siyang', '四羊方尊'],
  ['suyi', '素纱襌衣 马王堆'],
  ['bohua', '马王堆 T形帛画'],
  ['naomaobei', '镶金兽首玛瑙杯'],
  ['wuma', '鎏金舞马衔杯纹银壶'],
  ['xiangnang', '葡萄花鸟纹银香囊 唐'],
  ['mise', '秘色瓷莲花碗'],
  ['baochuang', '真珠舍利宝幢'],
  ['dakeding', '大克鼎'],
  ['qingming', '清明上河图 张择端'],
  ['jinou', '金瓯永固杯'],
  ['jingshan', '景山公园 万春亭 故宫'],
  ['tiantan', '天坛 祈年殿'],
  ['shichahai', '什刹海 胡同'],
  ['art798', '北京798艺术区'],
  ['bingmayong', '秦始皇兵马俑'],
  ['chengqiang', '西安城墙'],
  ['dayanta', '大雁塔 大唐不夜城'],
  ['huimin', '西安回民街 小吃'],
  ['zhuozheng', '拙政园'],
  ['pingjiang', '苏州平江路'],
  ['huqiu', '苏州虎丘'],
  ['shuangta', '苏州双塔 市集'],
  ['juzizhou', '长沙橘子洲'],
  ['yuelu', '岳麓山 爱晚亭'],
  ['taiping', '长沙太平老街'],
  ['waitan', '上海外滩 夜景'],
  ['yuyuan', '上海豫园'],
  ['suzhouhe', '上海苏州河 四行仓库', '四行仓库'],
  ['m50', '上海M50 苏州河 艺术区', 'M50创意园 涂鸦', 'M50创意园'],
];

// Best URLs observed across live curation runs. All were HEAD-verified (200 + image/*)
// at capture time; re-verified on every run of this script.
const CURATED = {
  gugong: 'https://x0.ifengimg.com/res/2022/04BDDC913CE12B461929223DC0E7DF855E69D261_size133_w1080_h565.jpeg',
  guobo: 'https://n.sinaimg.cn/sinakd20111/767/w940h627/20230417/bce7-9fe0c921c459fa9f5700464dd96b7471.jpg',
  shanli: 'https://imgs.qunarzz.com/sight/p0/1507/e1/781a94bdb9acb928455361cc8d0327dd.water.jpg_710x360_e27f2610.jpg',
  subo: 'https://k.sinaimg.cn/n/news/1_img/dfic/c4b46437/107/w683h1024/20190517/9d01-hwzkfpu7844397.jpg/w640slw.jpg',
  xiangbo: 'https://n.sinaimg.cn/sinakd20119/384/w2048h1536/20230203/c9aa-59c22c8c6aa4fc69e66911ca35951cc5.jpg',
  shangbo: 'https://d.ifengimg.com/q100/img1.ugc.ifeng.com/newugc/20200830/15/wemedia/f940e992da434ed8993e6ca28d57a22e6cf6235d_size342_w1200_h800.jpg',
  houmuwu: 'https://p1.ssl.qhimg.com/t0159b2f4f328d0a0bc.jpg',
  siyang: 'https://n.sinaimg.cn/sinakd10117/368/w600h568/20200310/b751-iqrhckn0695118.png',
  suyi: 'https://n.sinaimg.cn/sinacn22/470/w1242h828/20180426/048c-fztkpin8244987.jpg',
  bohua: 'https://n.sinaimg.cn/translate/600/w800h600/20180401/I7xI-fyssmme2722787.jpg',
  naomaobei: 'https://k.sinaimg.cn/n/sinakd10110/734/w1334h1000/20240527/aa72-5d00aa3172403c0114955b4bb2c41edc.jpg/w700d1q75cms.jpg?by=cms_fixed_width',
  wuma: 'https://n.sinaimg.cn/sinacn20121/100/w1500h1000/20190725/5014-iafwsqq1858182.jpg',
  xiangnang: 'https://k.sinaimg.cn/n/sinakd20112/436/w1080h956/20230418/d472-daea5512add880c689f472500fb130a2.jpg/w700d1q75cms.jpg',
  mise: 'https://k.sinaimg.cn/n/sinacn/20170805/2ce7-fyitpmh2130663.jpg/w700d1q75cms.jpg?by=cms_fixed_width',
  baochuang: 'https://n.sinaimg.cn/sinacn11/585/w831h554/20180330/0fb6-fyssmmc6100572.jpg',
  dakeding: 'https://font.hanyuguoxue.com/ciyu/image/4/50/62/13b265fee2.png',
  qingming: 'https://p7.itc.cn/q_70/images03/20220519/4d27656a34a34d2aa449c6de107ed6eb.jpeg',
  jinou: 'https://n.sinaimg.cn/sinakd20221229s/384/w2000h2384/20221229/c2d3-b092775235b9c260fc38d14bc0d86019.jpg',
  jingshan: 'https://n.sinaimg.cn/sinakd20122/600/w1080h1920/20221003/b136-b91693af81d881242aaa48a39482106f.jpg',
  tiantan: 'https://youimg1.c-ctrip.com/target/100316000000yw5wyE9A5.jpg',
  shichahai: 'https://k.sinaimg.cn/n/sinakd202176s/299/w1619h1080/20210706/7bb9-ksmehzs7788174.jpg/w700d1q75cms.jpg?by=cms_fixed_width',
  art798: 'https://k.sinaimg.cn/n/sinakd20110/251/w600h451/20230421/dbbd-d6534cad3edd60bba04c93d74eda4c33.jpg/w700d1q75cms.jpg',
  bingmayong: 'https://k.sinaimg.cn/n/sinakd20119/160/w1024h1536/20250522/dc11-da0c0f7c9fe2ba73514c87ee54dcbec1.jpg/w700d1q75cms.jpg?by=cms_fixed_width',
  chengqiang: 'https://n.sinaimg.cn/sinakd20109/2/w1000h602/20230513/c793-03d9973dbd230a3cc606e16789a1c0d7.jpg',
  dayanta: 'https://n.sinaimg.cn/sinacn10111/98/w1498h1000/20181218/3c0d-hqhtqsp8548237.jpg',
  huimin: 'https://n.sinaimg.cn/sinakd10100/600/w1500h700/20220614/3bc9-64208bfd3290196721c7a2b5c18913db.jpg',
  zhuozheng: 'https://n.sinaimg.cn/sinacn10109/16/w1920h1296/20190808/00c0-iaxiufn7397769.jpg',
  pingjiang: 'https://n.sinaimg.cn/sinacn20113/733/w1400h933/20190128/6dcb-hshmsth2584503.jpg',
  huqiu: 'https://n.sinaimg.cn/sinakd20211205ac/131/w2000h1331/20211205/4c9e-20772be733ad006cdc75efe282947088.jpg',
  shuangta: 'https://p1.ssl.qhimg.com/t018e5f6d015d9f1b8f.jpg',
  juzizhou: 'https://n.sinaimg.cn/sinacn10/144/w1589h955/20181002/782a-hkrzvkv4945432.jpg',
  yuelu: 'https://youimg1.c-ctrip.com/target/fd/tg/g2/M01/6B/AC/Cghzf1TAzTuARwb7AAQn0V9FJzc567.jpg',
  taiping: 'https://n.sinaimg.cn/sinakd20111/107/w1024h683/20221221/bd77-df98d27b7fd7775b338b244098bf6e4c.jpg',
  waitan: 'https://img.pconline.com.cn/images/upload/upc/tx/photoblog/1508/27/c14/11824993_11824993_1440683223656.jpg',
  yuyuan: 'https://n.sinaimg.cn/sinacn10018/232/w2048h1384/20191027/526e-ihmipqx3052588.jpg',
  suzhouhe: 'https://p0.ifengimg.com/pmop/2017/0824/F7EC914AE8F4A769DD5D26FDEF73A1851F3C44CC_size49_w690_h517.jpeg',
  m50: 'https://x0.ifengimg.com/res/2019/D20353B3708F5EDE8AF1B1140BB7C21E5C9D857D_size22_w500_h280.jpeg',
};

// Host priority: earlier = better. Entries with a dot are matched as exact domain or
// subdomain suffix; fragment entries (qunar, ctrip, dianping, mafengwo) match by substring.
const PREFERRED_HOSTS = [
  'ifengimg.com',
  'sinaimg.cn', 'sinaimg.com',
  'sohu.com',
  'meituan.net', 'dianping',
  'qhimg.com',
  'byteimg.com',
  'bcebos.com',
  'cfhsb.com',
  'ly.com',
  'qunar',
  'ctrip',
  'mafengwo',
];
// Known watermarked-stock / commercial-listing hosts: never accepted.
// (Spec list + same-category sites observed in results: shetu66 摄图, tukuppt 图客,
//  redocn 红动中国 — stock; alicdn — 1688/Taobao product thumbnails.)
const REJECTED_HOSTS = [
  '699pic', 'visioncn', 'photochina', 'baimiao', 'sheji',
  'gaotu', 'qiantu', 'sheun', '58pic', 'zcool',
  'shetu66', 'tukuppt', 'redocn', 'alicdn',
];
// Markers of Bing's generic "no results" fallback page (same images served for many
// unrelated queries). If any appears in a result set, the page is not query-specific.
const GENERIC_MARKERS = [
  '6b7cf911dc59bab5',        // qunarzz generic travel image
  'p4o5ijvhfxsabuqfiv9i',    // klook generic city image
  '50770/1381',              // 699pic generic photo
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function hostnameOf(u) {
  try { return new URL(u).hostname.toLowerCase(); } catch { return ''; }
}

// Returns priority rank (lower = better), or null if host must be rejected.
function hostRank(u) {
  const h = hostnameOf(u);
  if (!h) return null;
  for (const bad of REJECTED_HOSTS) if (h.includes(bad)) return null;
  for (let i = 0; i < PREFERRED_HOSTS.length; i++) {
    const p = PREFERRED_HOSTS[i];
    const match = p.includes('.') ? (h === p || h.endsWith('.' + p)) : h.includes(p);
    if (match) return i;
  }
  return PREFERRED_HOSTS.length; // last resort: any other host
}

function hasImageExt(u) {
  try { return /\.(jpe?g|png)$/i.test(new URL(u).pathname); } catch { return false; }
}

function isGenericPage(cands) {
  return cands.some((u) => GENERIC_MARKERS.some((mk) => u.includes(mk)));
}

async function headOk(u) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), HEAD_TIMEOUT_MS);
  try {
    const res = await fetch(u, {
      method: 'HEAD',
      headers: { 'User-Agent': UA },
      redirect: 'follow',
      signal: ctrl.signal,
    });
    if (res.status !== 200) return false;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    return ct.startsWith('image/');
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function searchCandidates(query) {
  const url = 'https://www.bing.com/images/search?q=' + encodeURIComponent(query) + '&form=HDRSC2';
  const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow' });
  if (!res.ok) return [];
  const html = await res.text();
  const out = [];
  const seen = new Set();
  const patterns = [
    /&quot;murl&quot;:&quot;(https?:[^&]+)&quot;/g,
    /"murl":"(https?:[^"]+)"/g, // fallback in case escaping differs
  ];
  for (const re of patterns) {
    let m;
    while ((m = re.exec(html)) !== null && out.length < MAX_CANDIDATES) {
      const u = m[1];
      if (!seen.has(u)) { seen.add(u); out.push(u); }
    }
    if (out.length >= MAX_CANDIDATES) break;
  }
  return out;
}

// Live-search fallback: try the primary query first and alternates if the result set is
// generic/empty or nothing verifies. `usedUrls` prevents assigning the same image to two
// different keys.
async function liveSearch(key, queries, usedUrls) {
  const info = { key, chosen: null, queriesTried: [], heads: 0, ms: 0 };
  const t0 = Date.now();
  for (const query of queries) {
    info.queriesTried.push(query);
    let cands;
    try {
      cands = await searchCandidates(query);
    } catch (e) {
      console.error(`[${key}] search error (${query}): ${e && e.message ? e.message : e}`);
      await sleep(QUERY_GAP_MS);
      continue;
    }
    if (cands.length === 0 || isGenericPage(cands)) {
      console.log(`[${key}] query "${query}" -> ${cands.length === 0 ? 'empty' : 'generic'} result set, trying alternate`);
      await sleep(QUERY_GAP_MS);
      continue;
    }
    const ranked = cands
      .map((u) => ({ u, rank: hostRank(u) }))
      .filter((x) => x.rank !== null)
      .sort((a, b) => a.rank - b.rank);
    const tried = new Set();
    outer:
    for (const { u } of ranked) {
      // Prefer https: if candidate is http, try its https version first.
      const variants = u.startsWith('http://')
        ? ['https://' + u.slice(7), u]
        : [u];
      for (const v of variants) {
        if (tried.has(v)) continue;
        tried.add(v);
        if (!hasImageExt(v)) continue;          // acceptance requires .jpg/.jpeg/.png
        if (usedUrls.has(v)) continue;          // uniqueness guard
        info.heads++;
        if (await headOk(v)) { info.chosen = v; break outer; }
        await sleep(HEAD_GAP_MS);
      }
    }
    if (info.chosen) break;
    await sleep(QUERY_GAP_MS);
  }
  info.ms = Date.now() - t0;
  return info;
}

function escapeHtml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function buildContactSheet(results) {
  const cells = Object.entries(results)
    .filter(([, url]) => url)
    .map(([key, url]) => `  <figure>
    <img src="${escapeHtml(url)}" alt="${escapeHtml(key)}" loading="lazy" referrerpolicy="no-referrer">
    <figcaption><strong>${escapeHtml(key)}</strong><br>${escapeHtml(url)}</figcaption>
  </figure>`)
    .join('\n');
  const nulls = Object.entries(results).filter(([, url]) => !url).map(([k]) => k);
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>Images contact sheet — ${Object.keys(results).length} keys</title>
<style>
  body { font-family: system-ui, sans-serif; background: #14161a; color: #e8e8e8; margin: 0; padding: 24px; }
  h1 { font-size: 20px; }
  .note { color: #9aa0a6; font-size: 13px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 16px; }
  figure { margin: 0; background: #1f2329; border-radius: 10px; padding: 10px; }
  img { max-width: 300px; width: 100%; display: block; border-radius: 6px; background: #000; }
  figcaption { font-size: 12px; margin-top: 8px; word-break: break-all; color: #c8ccd0; }
  figcaption strong { color: #ffd479; font-size: 14px; }
</style>
</head>
<body>
<h1>Contact sheet (${Object.values(results).filter(Boolean).length} images)</h1>
<p class="note">Null keys (no verified image): ${nulls.length ? escapeHtml(nulls.join(', ')) : 'none'}</p>
<div class="grid">
${cells}
</div>
</body>
</html>
`;
}

async function main() {
  const results = {};
  const usedUrls = new Set();
  let curatedCount = 0;
  let liveCount = 0;

  for (let i = 0; i < QUERIES.length; i++) {
    const [key, ...queries] = QUERIES[i];
    let chosen = null;
    let source = 'none';

    // 1) curated URL, re-verified with the same HEAD check
    const cur = CURATED[key];
    if (cur && hasImageExt(cur) && !usedUrls.has(cur) && hostRank(cur) !== null) {
      if (await headOk(cur)) { chosen = cur; source = 'curated'; }
      else console.log(`[${key}] curated URL failed verification, falling back to live search`);
      await sleep(HEAD_GAP_MS);
    }

    // 2) live Bing search fallback
    if (!chosen) {
      const info = await liveSearch(key, queries, usedUrls);
      chosen = info.chosen;
      source = chosen ? 'live' : 'none';
    }

    results[key] = chosen;
    if (chosen) {
      usedUrls.add(chosen);
      if (source === 'curated') curatedCount++; else liveCount++;
    }
    console.log(
      `[${String(i + 1).padStart(2)}/${QUERIES.length}] ${key} (${source}): ${chosen ?? 'NULL'}`
    );
    if (i < QUERIES.length - 1) await sleep(QUERY_GAP_MS);
  }

  writeFileSync(IMAGES_JSON, JSON.stringify(results, null, 2) + '\n', 'utf8');
  writeFileSync(SHEET_HTML, buildContactSheet(results), 'utf8');

  // Host distribution summary
  const hosts = {};
  for (const url of Object.values(results)) {
    if (!url) continue;
    const h = hostnameOf(url);
    hosts[h] = (hosts[h] || 0) + 1;
  }
  const nullKeys = Object.entries(results).filter(([, v]) => !v).map(([k]) => k);
  console.log('--- summary ---');
  console.log(`resolved: ${Object.keys(results).length - nullKeys.length}/${Object.keys(results).length} (curated: ${curatedCount}, live-search: ${liveCount})`);
  console.log('null keys: ' + (nullKeys.length ? nullKeys.join(', ') : 'none'));
  console.log('host distribution:');
  for (const [h, n] of Object.entries(hosts).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${h}: ${n}`);
  }
  console.log(`wrote: ${IMAGES_JSON}`);
  console.log(`wrote: ${SHEET_HTML}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
