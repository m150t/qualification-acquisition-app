"use client";

import { deleteStudyData } from "./deleteStudyData";
import { daysBetween } from "@/lib/studyDate";
import { useMemo, useState } from "react";
import { useDashboardData } from "./useDashboardData";
import { summarizeStudy } from "./summarizeStudy";
import { StudySummary } from "./StudySummary";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Calendar,
  Sparkles,
  ChevronRight,
  Clock,
} from 'lucide-react';
import { getAuthHeaders } from "@/lib/authClient";

export default function Dashboard() {
  const router = useRouter();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isProcessingResult, setIsProcessingResult] = useState(false);

  const { goal, tasks, reports, todayKey, plannedDates, totalPlannedTasks, clearStudyData } = useDashboardData();
  const summary = useMemo(
    () => summarizeStudy(reports, todayKey, plannedDates, totalPlannedTasks),
    [reports, todayKey, plannedDates, totalPlannedTasks],
  );
  const { totalProgress, shouldShowPlanReview } = summary;
  const studyProgressText = `${totalProgress}%`;

  // 試験日まであと何日
  const daysUntilExam = goal?.examDate ? daysBetween(todayKey, goal.examDate) : null;
  const displayDaysUntilExam =
    daysUntilExam == null ? null : Math.max(0, daysUntilExam);
  const isExamOver = daysUntilExam != null && daysUntilExam < 0;

  // あいさつ（今の時刻で判定）
  const greeting = useMemo(() => {
    const h = new Date().getHours();
    if (h < 5) return '夜更かしさんですね';
    if (h < 11) return 'おはようございます';
    if (h < 18) return 'こんにちは';
    return 'こんばんは';
  }, []);

  const handlePassed = async () => {
    if (
      !window.confirm(
        '合格おめでとうございます！この試験に関するデータを削除します。よろしいですか？',
      )
    ) {
      return;
    }

    setIsProcessingResult(true);
    setStatusMessage(null);
    try {
      await deleteStudyData(await getAuthHeaders());
      clearStudyData();
      setStatusMessage(
        'データを削除しました。次の目標を設定して新しい学習を始めましょう。',
      );
    } catch (e) {
      console.error('failed to process pass result', e);
      alert('処理中にエラーが発生しました。時間をおいて再度お試しください。');
    } finally {
      setIsProcessingResult(false);
    }
  };

  const handleReschedule = () => {
    setStatusMessage('次の試験日を設定して、新しい計画を作成しましょう。');
    router.push('/goal');
  };


  return (
    <div className="min-h-screen bg-gray-50 pb-20">
      {/* ===== Header ===== */}
      <header className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white">
        <div className="p-4 pt-6">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <p className="text-sm text-blue-100">{greeting}</p>
              <h1 className="mt-1 text-white">今日も頑張りましょう</h1>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20">
              <Sparkles className="h-5 w-5 text-white" />
            </div>
          </div>

          {/* Exam Info Card */}
          {goal ? (
            <Card className="border-white/20 bg-white/10 p-4 backdrop-blur-sm">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <p className="text-sm text-blue-100">{goal.certName}</p>
                  <div className="mt-1 flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-white" />
                  <p className="text-white">{goal.examDate}</p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-2xl text-white">
                  {displayDaysUntilExam ?? '―'}
                </p>
                <p className="text-sm text-blue-100">日</p>
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                  <span className="text-blue-100">学習進捗</span>
                  <span className="text-white">{studyProgressText}</span>
                </div>
                <Progress value={totalProgress} className="h-2 bg-white/20" />
              </div>
            </Card>
          ) : (
            <Card className="border-white/20 bg-white/10 p-4 backdrop-blur-sm">
              <div className="space-y-2">
                <p className="text-sm text-blue-50">
                  まだ目標が設定されていません。目標を設定して学習を開始しましょう。
                </p>
                <Button
                  size="sm"
                  className="bg-white text-blue-700 hover:bg-blue-50"
                  onClick={() => router.push('/goal')}
                >
                  目標を設定する
                </Button>
              </div>
            </Card>
          )}
        </div>
      </header>

      {/* ===== Main Content ===== */}
      <div className="-mt-2 space-y-4 p-4">
        {/* 今日のタスク */}
        <Card className="p-4">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-gray-900">今日のタスク</h2>
            <span className="text-sm text-blue-600">
              {tasks.length ? `${tasks.length}件` : '未設定'}
            </span>
          </div>

          {tasks.length === 0 ? (
            <p className="text-sm text-gray-600">
              まだ今日のタスクがありません。
              目標設定から学習計画を確定すると、自動でタスクが生成されます。
            </p>
          ) : (
            <div className="space-y-3">
              {tasks.map((task) => (
                <div
                  key={task.id}
                  className="rounded-lg border-2 border-gray-200 bg-white p-3"
                >
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-gray-900">{task.title}</p>
                      <div className="mt-1 flex items-center gap-3">
                        <span className="flex items-center gap-1 text-xs text-gray-500">
                          <Clock className="h-3 w-3" />
                          {task.duration}
                        </span>
                        {task.category && (
                          <span className="text-xs text-blue-600">
                            {task.category}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* 試験結果入力（試験日を過ぎたとき） */}
        {isExamOver && (
          <Card className="border-red-200 bg-red-50 p-4">
            <h3 className="m-0 leading-tight text-gray-900">試験結果を教えてください</h3>
            <p className="m-0 text-sm leading-tight text-gray-700">試験日を過ぎています。結果を選択してください。</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Button
                size="sm"
                className="h-auto w-full whitespace-normal break-words !text-xs bg-green-600 text-white hover:bg-green-700"
                onClick={handlePassed}
                disabled={isProcessingResult}
              >
                合格した（データを削除）
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-auto w-full whitespace-normal break-words !text-xs bg-white text-black border-gray-300 hover:bg-gray-100"
                onClick={handleReschedule}
                disabled={isProcessingResult}
              >
                試験日を再設定する
              </Button>
            </div>
            {statusMessage && (
              <p className="mt-3 text-sm text-gray-700">{statusMessage}</p>
            )}
          </Card>
        )}

        {/* 日報 CTA */}
        <Card className="border-blue-200 bg-gradient-to-br from-indigo-50 to-blue-50 p-4">
          <div className="mb-3 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-600">
              <Sparkles className="h-5 w-5 text-white" />
            </div>
            <div className="flex-1">
              <h3 className="text-gray-900">今日の学習を記録</h3>
              <p className="text-sm text-gray-600">
                記録した日報は、この画面の統計に反映されます。
              </p>
              {shouldShowPlanReview && (
                <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                  <p>お忙しいですか？計画を見直して立て直しましょう！</p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="mt-2 w-full !text-xs bg-white text-black border-gray-300 hover:bg-gray-100"
                    onClick={() => router.push('/goal')}
                  >
                    計画を修正する
                  </Button>
                </div>
              )}
            </div>
          </div>
          <Button
            onClick={() => router.push('/report')}
            className="w-full bg-blue-600 text-white hover:bg-blue-700"
          >
            日報を書く
            <ChevronRight className="ml-2 h-4 w-4" />
          </Button>
        </Card>

        <StudySummary summary={summary} />

      </div>

      {/* ===== フッター ===== */}
      <nav className="fixed bottom-0 left-0 right-0 border-t bg-white">
        <div className="mx-auto flex h-14 max-w-md items-center justify-around text-xs">
          <button
            className="flex flex-col items-center text-blue-600"
            onClick={() => router.push('/home')}
          >
            <span>ホーム</span>
          </button>
          <button
            className="flex flex-col items-center text-gray-600"
            onClick={() => router.push('/calendar')}
          >
            <span>カレンダー</span>
          </button>
          <button
            className="flex flex-col items-center text-gray-600"
            onClick={() => router.push('/report')}
          >
            <span>日報</span>
          </button>
          <button
            className="flex flex-col items-center text-gray-600"
            onClick={() => router.push('/goal')}
          >
            <span>目標</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
