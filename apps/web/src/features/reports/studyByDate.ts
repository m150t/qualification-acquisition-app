import { parseStudyDate } from "@/lib/studyDate";

export type Report = {
  date: string;
  studyTime: number | null;
  tasksCompleted: number | null;
  content: string;
  taskStatuses?: Record<string, boolean> | null;
  aiComment?: string | null;
  savedAt: string;
};

type StudyDay = { hours: number; latest: Report };

function savedTime(report: Report): number {
  return Date.parse(report.savedAt) || 0;
}

// 日報はその日の合計を保存する。入力順に依存せず、0時間への訂正も反映する。
export function studyByDate(reports: Report[]) {
  const days = new Map<string, StudyDay>();
  let latestReport: Report | null = null;
  for (const report of reports) {
    if (!parseStudyDate(report.date)) continue;
    const previous = days.get(report.date);
    if (previous && savedTime(report) <= savedTime(previous.latest)) continue;
    const hours = Number(report.studyTime);
    days.set(report.date, { latest: report, hours: Number.isFinite(hours) && hours > 0 ? hours : 0 });
    if (!latestReport || savedTime(report) > savedTime(latestReport)) latestReport = report;
  }
  return { days, latestReport };
}

// 暦日の文字列で比較し、端末のタイムゾーンによる月初のずれを防ぐ。
export function monthTotals(days: Map<string, StudyDay>, month: string) {
  let daysCompleted = 0;
  let totalHours = 0;
  for (const [date, day] of days) {
    if (date.slice(0, 7) !== month || !day.hours) continue;
    daysCompleted++;
    totalHours += day.hours;
  }
  return { daysCompleted, totalHours };
}
