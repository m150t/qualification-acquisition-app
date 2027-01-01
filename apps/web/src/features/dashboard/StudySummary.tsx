import { BookOpen, Sparkles, Target, TrendingUp } from "lucide-react";
import { Card } from "@/components/ui/card";
import type { summarizeStudy } from "./summarizeStudy";

export function StudySummary({ summary }: { summary: ReturnType<typeof summarizeStudy> }) {
  const { streakDays, totalTasksCompleted, totalPlannedTasks, totalStudyHoursText, latestReport } = summary;
  return (
    <>
      {/* 統計3つ */}
      <div className="grid grid-cols-3 gap-3">
        <Card className="p-3 text-center">
          <div className="mx-auto mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-green-100">
            <Target className="h-4 w-4 text-green-600" />
          </div>
          <p className="text-xl text-gray-900">{streakDays}</p>
          <p className="mt-0.5 text-xs text-gray-600">連続日数</p>
        </Card>
        <Card className="p-3 text-center">
          <div className="mx-auto mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100">
            <BookOpen className="h-4 w-4 text-blue-600" />
          </div>
          <p className="text-xl text-gray-900">
            {totalTasksCompleted}/{totalPlannedTasks}
          </p>
          <p className="mt-0.5 text-xs text-gray-600">
            完了タスク数
          </p>
        </Card>
        <Card className="p-3 text-center">
          <div className="mx-auto mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-purple-100">
            <TrendingUp className="h-4 w-4 text-purple-600" />
          </div>
          <p className="text-xl text-gray-900">
            {totalStudyHoursText}
          </p>
          <p className="mt-0.5 text-xs text-gray-600">総学習時間</p>
        </Card>
      </div>

      {/* 直近日報サマリ */}
      <Card className="border-amber-200 bg-amber-50 p-4">
        <div className="flex items-start gap-3">
          <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-amber-500">
            <Sparkles className="h-4 w-4 text-white" />
          </div>
          <div className="space-y-1">
            <p className="mb-1 text-sm text-gray-900">直近の日報サマリ</p>

            {latestReport ? (
              <>
                <p className="text-xs text-gray-700">
                  日付：{latestReport.date}／ 学習時間：
                  {latestReport.studyTime ?? '-'} 時間 ／ 完了タスク：
                  {latestReport.tasksCompleted ?? '-'} 件
                </p>
                <p className="mt-1 text-sm text-gray-700">
                  {latestReport.content || '（内容未入力）'}
                </p>
                {latestReport.aiComment && (
                  <p className="mt-2 text-xs text-gray-700">
                    AIコメント：{latestReport.aiComment}
                  </p>
                )}
              </>
            ) : (
              <p className="text-sm text-gray-700">
                まだ日報が登録されていません。今日の学習を「日報」
                タブから記録してみましょう。
              </p>
            )}
          </div>
        </div>
      </Card>
    </>
  );
}
