/**
 * 照片兜底的检索主体提取：
 * 1. 本条消息里有实体后缀（博物馆/楼/塔…）→ 用它
 * 2. 否则用消息里提到的城市名
 * 3. 否则剥掉看图意图词后的名词短语（如「热干面」）
 * 4. 追问无主体（「有照片吗」「照片呢」）→ 从近到远扫最近几轮对话
 */
import { GAZETTEER } from "./atlas-map";

// 复合后缀优先（避免 lazy 前缀被单字后缀「湖/山」抢先截断，如「湖南博物院」截成「湖」）
const ENT_LONG = /[一-龥]{2,10}?(?:博物馆|博物院|纪念馆|美术馆|大桥|江滩|老街|遗址|公园)/;
const ENT_SHORT = /[一-龥]{2,10}?(?:楼|阁|塔|寺|祠|陵|湖|山|巷|窟|洞|岛)/;

function matchEnt(text: string): string {
  return ENT_LONG.exec(text)?.[0] || ENT_SHORT.exec(text)?.[0] || "";
}

/** 剥掉匹配里前导的动词/虚词（"有黄鹤楼"→"黄鹤楼"、"给我看看湖南博物院"→"湖南博物院"） */
function cleanEnt(s: string): string {
  return s.replace(/^[在有想要去看给是我你他她它一张几张游览参观]+/, "");
}

/** 返回用于图片检索的主体词；提取不到返回空串 */
export function findPhotoSubject(message: string, hist: { role: string; content: string }[]): string {
  const hitCity = GAZETTEER.find((g) => message.includes(g.name));
  // 无后缀实体/城市名时，剥掉看图意图词取名词短语（如「热干面」）
  const stripped = message
    .replace(
      /(的照片|的图片|实拍图?|给我看看|看看|给我|一张|几张|照片|图片|呢|啊|吗|吧|，|。|,|？|!|！)/g,
      ""
    )
    .trim();
  let q =
    cleanEnt(matchEnt(message)) ||
    hitCity?.name ||
    (stripped.length >= 2 && !/照片|图片/.test(stripped) ? stripped.slice(0, 12) : "");
  // 追问无主体 → 从近到远扫最近几轮对话找主体
  if (!q) {
    for (let i = hist.length - 1; i >= 0 && !q; i--) {
      const c = hist[i].content;
      const e = matchEnt(c);
      // 含「的」的匹配多为碎句（如「想去武汉的黄鹤楼」），不如用城市名
      const entity = e && !e.includes("的") && e.length >= 3 ? cleanEnt(e) : "";
      const g = GAZETTEER.find((g2) => c.includes(g2.name));
      q = entity || g?.name || "";
    }
  }
  return q;
}
