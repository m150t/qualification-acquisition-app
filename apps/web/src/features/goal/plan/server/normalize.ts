import { shiftStudyDate } from "@/lib/studyDate";
import type { PlanDay } from "./types";

export function expandStages(
  stages: { theme: string; tasks: string[] }[],
  window: { startDate: string; totalDays: number },
): PlanDay[] {
  const plan: PlanDay[] = [];
  // 段階の境界を累積日数で丸め、割り切れない期間でも最終日まで埋める。
  stages.forEach(({ theme, tasks }, index) => {
    const start = plan.length;
    const end = Math.floor((index + 1) * window.totalDays / stages.length);
    const days = end - start;
    for (let offset = 0; offset < days; offset++) {
      // 短い段階でも全課題を使い、長い段階では順に反復する。
      const daily = days > tasks.length
        ? [tasks[offset % tasks.length]]
        : tasks.filter((_, i) => i % days === offset);
      plan.push({
        date: shiftStudyDate(window.startDate, plan.length),
        theme: days === 1 ? theme : `${theme}（${offset + 1}/${days}）`,
        tasks: daily,
      });
    }
  });
  return plan;
}
