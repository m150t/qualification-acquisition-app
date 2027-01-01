import { daysBetween, parseStudyDate, shiftStudyDate } from "@/lib/studyDate";

import { studyByDate, type Report } from "../reports/studyByDate";

function toNumber(value: unknown): number | null {
  const parsed = typeof value === "string" ? Number(value) : value;
  if (typeof parsed === "number" && Number.isFinite(parsed)) {
    return parsed;
  }
  return null;
}

export function summarizeStudy(reports: Report[], todayKey: string, plannedDates: string[], totalPlannedTasks: number) {
  const { days, latestReport } = studyByDate(reports);

  let totalTasksCompleted = 0;
  let totalStudyHours = 0;
  for (const { latest, hours } of days.values()) {
    totalTasksCompleted += toNumber(latest.tasksCompleted) ?? 0;
    totalStudyHours += hours;
  }
  let streakDays = 0;
  let key = todayKey;
  while (key && (days.get(key)?.hours ?? 0) > 0) {
    streakDays++;
    key = shiftStudyDate(key, -1);
  }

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
