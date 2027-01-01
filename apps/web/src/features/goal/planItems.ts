import { daysBetween, getPlanWindow, shiftStudyDate, studyDate } from "@/lib/studyDate";

export type DayPlan = {
  dayIndex: number;
  date: string; // 'YYYY-MM-DD'
  theme: string;
  topics: string[];
};

export function calcWeeksUntilExam(examDateStr: string): number | null {
  const days = daysBetween(studyDate(), examDateStr);
  return days === null ? null : Math.max(0, Math.ceil(days / 7));
}

export type ApiPlanItem = {
  date?: string;
  theme?: string;
  tasks?: string[];
  topics?: string[];
};

export function normalizePlanItems(items: ApiPlanItem[]): DayPlan[] {
  const today = studyDate();

  return items.map((item, index) => {
    const rawTopics = Array.isArray(item.tasks)
      ? item.tasks
      : Array.isArray(item.topics)
        ? item.topics
        : [];
    const topics = rawTopics.map((t) => String(t)).filter(Boolean);

    const date = item.date
      ? item.date
      : shiftStudyDate(today, index);

    return {
      dayIndex: index + 1,
      date,
      theme: typeof item.theme === 'string' ? item.theme : '',
      topics,
    };
  });
}

/**
 * APIが死んだ時の超雑フォールバック（weeklyTemplate依存を消す）
 */
export function buildFallbackPlan(examDate: string): DayPlan[] {
  const window = getPlanWindow(examDate);
  if (!window) return [];
  const { startDate, totalDays } = window;

  const baseTopics = ['試験範囲を確認', '公式Doc/教材を読む', '手を動かす', '問題演習', '復習'];

  return Array.from({ length: totalDays }).map((_, i) => {
    const dateStr = shiftStudyDate(startDate, i);
    const isLast = i === totalDays - 1;

    return {
      dayIndex: i + 1,
      date: dateStr,
      theme: isLast ? '総復習・仕上げ' : '学習/演習',
      topics: isLast ? ['模試', '弱点の総復習'] : baseTopics,
    };
  });
}
