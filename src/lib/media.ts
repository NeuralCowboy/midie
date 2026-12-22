import { IMG as IMG_URLS } from "./img-data";

/** 图片库：key → 真实图片 URL（img-data.ts 为准，由 scripts/curate-images.mjs 验证生成） */
export const IMG: Record<string, string> = IMG_URLS;

/** 文物名 → 图片 key */
const RELIC_KEY: Record<string, string> = {
  "《清明上河图》": "qingming",
  "金瓯永固杯": "jinou",
  "后母戊鼎": "houmuwu",
  "四羊方尊": "siyang",
  "镶金兽首玛瑙杯": "naomaobei",
  "鎏金舞马衔杯纹银壶": "wuma",
  "葡萄花鸟纹银香囊": "xiangnang",
  "秘色瓷莲花碗": "mise",
  "真珠舍利宝幢": "baochuang",
  "素纱襌衣": "suyi",
  "T 形帛画": "bohua",
  "大克鼎": "dakeding",
};

/** 景点名 → 图片 key */
export const SPOT_KEY: Record<string, string> = {
  "故宫博物院": "gugong",
  "景山公园万春亭": "jingshan",
  "国家博物馆": "guobo",
  "天坛公园": "tiantan",
  "什刹海·胡同": "shichahai",
  "798 艺术区": "art798",
  "陕西历史博物馆": "shanli",
  "秦始皇帝陵博物院": "bingmayong",
  "西安城墙": "chengqiang",
  "大雁塔·大唐不夜城": "dayanta",
  "回民街·小南门早市": "huimin",
  "苏州博物馆": "subo",
  "拙政园": "zhuozheng",
  "平江路": "pingjiang",
  "虎丘": "huqiu",
  "双塔市集": "shuangta",
  "湖南博物院": "xiangbo",
  "橘子洲": "juzizhou",
  "岳麓山·爱晚亭": "yuelu",
  "太平老街": "taiping",
  "上海博物馆": "shangbo",
  "外滩·陆家嘴": "waitan",
  "豫园·城隍庙": "yuyuan",
  "苏州河步道": "suzhouhe",
  "M50/西岸": "m50",
};

export function relicImg(name: string): string | undefined {
  const k = RELIC_KEY[name];
  return k ? IMG[k] : undefined;
}
export function spotImg(name: string): string | undefined {
  const k = SPOT_KEY[name];
  return k ? IMG[k] : undefined;
}
export function museumImg(slug: string): string | undefined {
  return IMG[slug];
}
