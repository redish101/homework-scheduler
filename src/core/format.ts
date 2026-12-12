export function fmtMinutes(minutes: number): string {
  const m = Math.round(minutes);
  if (m < 60) return m + " 分";
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r === 0 ? h + " 小时" : h + " 小时 " + r + " 分";
}

export function fmtShort(minutes: number): string {
  const m = Math.round(minutes);
  if (m < 60) return m + "m";
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r === 0 ? h + "h" : h + "h" + r + "m";
}

export function fmtClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
}

export function fmtTime(ts: number): string {
  const d = new Date(ts);
  return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
}

export function fmtDate(ts: number): string {
  const d = new Date(ts);
  return d.getMonth() + 1 + " 月 " + d.getDate() + " 日 " + fmtTime(ts);
}

export function pct(x: number): string {
  return Math.round(x * 100) + "%";
}

export function signed(x: number): string {
  const v = Math.round(x);
  return (v > 0 ? "+" : "") + v;
}
