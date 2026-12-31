const tokyo = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export const MAX_PLAN_DAYS = 366;
const DAY_MS = 86_400_000;

// 現在時刻から学習日を決めるときだけ、通知 Lambda と同じ日本時間に変換する。
export function studyDate(now = new Date()): string {
  return tokyo.format(now);
}

// YYYY-MM-DD は暦日として扱い、端末のタイムゾーンや夏時間の影響を避ける。
export function parseStudyDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value) ? date : null;
}

export function shiftStudyDate(value: string, days: number): string {
  const date = parseStudyDate(value);
  if (!date || !Number.isInteger(days)) return "";
  date.setUTCDate(date.getUTCDate() + days);
  if (!Number.isFinite(date.getTime()) || date.getUTCFullYear() < 0 || date.getUTCFullYear() > 9999) return "";
  return date.toISOString().slice(0, 10);
}

export function daysBetween(start: string, end: string): number | null {
  const from = parseStudyDate(start);
  const to = parseStudyDate(end);
  return from && to ? (to.getTime() - from.getTime()) / DAY_MS : null;
}

// AI と代替計画で日数と終端を揃える。当日・過去の試験日は従来通り1日分とする。
export function getPlanWindow(examDate: string, now = new Date()) {
  const startDate = studyDate(now);
  const remaining = daysBetween(startDate, examDate.trim());
  if (remaining === null) return null;
  const totalDays = Math.max(1, Math.min(MAX_PLAN_DAYS, remaining));
  return { startDate, endDate: shiftStudyDate(startDate, totalDays - 1), totalDays };
}
