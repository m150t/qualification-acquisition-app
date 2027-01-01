import { useRef, useEffect, useState } from "react";
import { studyDate } from "@/lib/studyDate";
import type { Report } from "../reports/studyByDate";
import { getAuthHeaders } from "@/lib/authClient";

type StudyGoal = {
  certName: string;
  examDate: string; // 'YYYY-MM-DD'
  weeklyHours: number | null;
};

type DayPlan = {
  date: string;      // 'YYYY-MM-DD'
  theme: string;
  topics?: string[];
  tasks?: string[];
};

type UiTask = {
  id: number;
  title: string;
  duration: string;
  category?: string;
};

function getDayPlanTasks(plan: DayPlan): string[] {
  if (Array.isArray(plan.topics)) return plan.topics;
  if (Array.isArray(plan.tasks)) return plan.tasks;
  return [];
}

export function useDashboardData() {
  const [goal, setGoal] = useState<StudyGoal | null>(null);
  const [tasks, setTasks] = useState<UiTask[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [totalPlannedTasks, setTotalPlannedTasks] = useState(0);
  const [plannedDates, setPlannedDates] = useState<string[]>([]);
  const [todayKey, setTodayKey] = useState(() => studyDate());

  const activeRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    // 復帰時の再取得や削除後に、古い応答が画面を上書きしないようにする。
    async function fetchAll() {
      activeRequest.current?.abort();
      const controller = new AbortController();
      activeRequest.current = controller;
      const { signal } = controller;
      let authHeaders: Record<string, string>;
      try {
        authHeaders = await getAuthHeaders();
        if (signal.aborted) return;
      } catch (error) {
        if (signal.aborted) return;
        console.error("failed to load auth headers", error);
        setGoal(null);
        setTasks([]);
        setReports([]);
        setTotalPlannedTasks(0);
        return;
      }

      // 1. 目標＋計画
      try {
        const goalRes = await fetch('/api/goals', {
          headers: authHeaders,
          signal,
        });
        if (goalRes.ok) {
          const data = await goalRes.json();
          if (signal.aborted) return;
          // 期待する形：
          // { goal: { certName, examDate, weeklyHours }, plan: DayPlan[] }
          if (data.goal) {
            setGoal({
              certName: data.goal.certName,
              examDate: data.goal.examDate,
              weeklyHours: data.goal.weeklyHours ?? null,
            });
          }

          if (Array.isArray(data.plan)) {
            const plannedTasksCount = data.plan.reduce(
              (sum: number, p: DayPlan) => {
                const rawTasks = getDayPlanTasks(p);
                return sum + rawTasks.length;
              },
              0,
            );
            setTotalPlannedTasks(plannedTasksCount);
            setPlannedDates(
              data.plan
                .map((p: DayPlan) => p.date)
                .filter((date: string) => Boolean(date)),
            );

            // 今日の日付の DayPlan を探して tasks に変換
            const todayPlan: DayPlan | undefined = data.plan.find(
              (p: DayPlan) => p.date === todayKey,
            );

            if (todayPlan) {
              const rawTopics = getDayPlanTasks(todayPlan);
              const uiTasks: UiTask[] = rawTopics.map(
                (t: string, idx: number) => ({
                  id: idx + 1,
                  title: t,
                  duration: '30分', // ひとまず固定表示
                  category: todayPlan.theme,
                }),
              );
              setTasks(uiTasks);
            } else {
              setTasks([]);
            }
          } else {
            setTotalPlannedTasks(0);
            setPlannedDates([]);
          }
        } else {
          console.error('failed to load /api/goals', await goalRes.text());
          setTotalPlannedTasks(0);
          setPlannedDates([]);
        }
      } catch (e) {
        if (signal.aborted) return;
        console.error('error fetching /api/goals', e);
        setTotalPlannedTasks(0);
        setPlannedDates([]);
      }

      // 2. 日報一覧
      try {
        const repRes = await fetch('/api/reports', {
          headers: authHeaders,
          signal,
        });
        if (repRes.ok) {
          const data = await repRes.json();
          if (signal.aborted) return;
          if (Array.isArray(data.reports)) {
            setReports(data.reports);
          }
        } else {
          console.error('failed to load /api/reports', await repRes.text());
        }
      } catch (e) {
        if (signal.aborted) return;
        console.error('error fetching /api/reports', e);
      }
    }

    void fetchAll();
    const handleFocus = () => {
      const current = studyDate();
      if (current !== todayKey) setTodayKey(current);
      else void fetchAll();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        handleFocus();
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      activeRequest.current?.abort();
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [todayKey]);

  function clearStudyData() {
    activeRequest.current?.abort();
    setPlannedDates([]);
    setTotalPlannedTasks(0);
    setGoal(null);
    setTasks([]);
    setReports([]);
  }

  return { goal, tasks, reports, totalPlannedTasks, plannedDates, todayKey, clearStudyData };
}
