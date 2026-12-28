/**
 * 旅行日期守卫：模型幻觉日期（过去/超远/格式错）一律回退到明天。
 * 只采信 [今天, 今天+30] 内的 YYYY-MM-DD。
 */

export function fmtDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** 校验模型给的日期字符串；合法返回原值，否则返回明天 */
export function resolveTravelDate(md: string, now: Date = new Date()): string {
  const tomorrow = fmtDate(new Date(now.getTime() + 86_400_000));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(md)) return tomorrow;
  if (md < fmtDate(now)) return tomorrow;
  if (md > fmtDate(new Date(now.getTime() + 30 * 86_400_000))) return tomorrow;
  return md;
}
