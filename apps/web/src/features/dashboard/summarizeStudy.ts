import { daysBetween, parseStudyDate, shiftStudyDate } from "@/lib/studyDate";

export type Report = {
  date: string; // 'YYYY-MM-DD'
  studyTime: number | null;
  tasksCompleted: number | null;
  content: string;
  aiComment?: string;
  savedAt: string;
};

function toNumber(value: unknown): number | null {
  const parsed = typeof value === "string" ? Number(value) : value;
  if (typeof parsed === "number" && Number.isFinite(parsed)) {
    return parsed;
  }
  return null;
}

// 同じ日の再記録は最新の1件だけを集計する。
export function summarizeStudy(reports: Report[], todayKey: string, plannedDates: string[], totalPlannedTasks: number) {
  const byDate = new Map<string, Report>();
  for (const report of reports) {
    if (!report.date) continue;
    const existing = byDate.get(report.date);
    if (!existing || (Date.parse(report.savedAt) || 0) > (Date.parse(existing.savedAt) || 0)) {
      byDate.set(report.date, report);
    }
  }

  let totalTasksCompleted = 0;
  let totalStudyHours = 0;
  for (const report of byDate.values()) {
    totalTasksCompleted += toNumber(report.tasksCompleted) ?? 0;
    totalStudyHours += toNumber(report.studyTime) ?? 0;
  }
  let streakDays = 0;
  let key = todayKey;
  while (key && (byDate.get(key)?.studyTime ?? 0) > 0) {
    streakDays++;
    key = shiftStudyDate(key, -1);
  }

  const latestReport = [...reports].sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt))[0] ?? null;
  const last = latestReport?.date;
  const base = last && parseStudyDate(last)
    ? last
    : plannedDates.filter(date => date <= todayKey && parseStudyDate(date)).sort()[0];

  return {
    latestReport,
    streakDays,
    totalTasksCompleted,
    totalPlannedTasks,
    totalStudyHoursText: Number.isFinite(totalStudyHours) ? String(totalStudyHours) : "0",
    totalProgress: totalPlannedTasks ? Math.min(100, Math.round(totalTasksCompleted / totalPlannedTasks * 100)) : 0,
    shouldShowPlanReview: !!totalPlannedTasks && !!base && (daysBetween(base, todayKey) ?? 0) >= 3,
  };
}
