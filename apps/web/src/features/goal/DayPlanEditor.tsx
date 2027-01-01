import { useState } from 'react';
import { Edit2 } from 'lucide-react';
import { parseStudyDate } from '@/lib/studyDate';
import type { DayPlan } from './planItems';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

function formatJP(dateStr: string): string {
  const d = parseStudyDate(dateStr);
  if (!d) return dateStr;
  return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日`;
}

type Props = {
  plan: DayPlan[];
  onChange: (dayIndex: number, changes: Partial<Pick<DayPlan, 'theme' | 'topics'>>) => void;
};

export function DayPlanEditor({ plan, onChange }: Props) {
  const [editingDayIndex, setEditingDayIndex] = useState<number | null>(null);

  const handleUpdateDayTopics = (dayIndex: number, text: string) => {
    const topics = text
      .split('\n')
      .map((t) => t.trim())
      .filter(Boolean);
    onChange(dayIndex, { topics });
  };

  return (
    <div className="space-y-3">
      {plan.map((day) => (
        <Card key={day.date} className="p-4">
          <div className="mb-3 flex items-start justify-between">
            <div className="flex-1">
              <div className="mb-1 flex items-center gap-2">
                <span className="text-sm text-gray-600">Day {day.dayIndex}</span>
                <span className="text-sm text-gray-500">{formatJP(day.date)}</span>
                {day.topics.length === 0 && (
                  <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">休み</span>
                )}
              </div>
              <h3 className="text-gray-900">{day.topics.length === 0 ? '休み' : day.theme}</h3>
            </div>
            <button
              type="button"
              onClick={() => setEditingDayIndex(editingDayIndex === day.dayIndex ? null : day.dayIndex)}
              className="p-1 text-blue-600"
            >
              <Edit2 className="h-4 w-4" />
            </button>
          </div>

          {editingDayIndex === day.dayIndex ? (
            <div className="space-y-2">
              <Label>テーマを編集</Label>
              <input
                type="text"
                defaultValue={day.theme}
                onBlur={(e) => onChange(day.dayIndex, { theme: e.target.value })}
                className="w-full rounded-lg border border-gray-300 p-2"
              />
              <Label>学習内容（1行1トピック）</Label>
              <Textarea
                defaultValue={day.topics.join('\n')}
                rows={3}
                className="w-full"
                onBlur={(e) => handleUpdateDayTopics(day.dayIndex, e.target.value)}
              />
              <Button
                type="button"
                onClick={() => setEditingDayIndex(null)}
                className="w-full bg-blue-600 text-white hover:bg-blue-700"
              >
                編集を終了
              </Button>
            </div>
          ) : (
            <>
              {day.topics.length > 0 ? (
                <ul className="space-y-1">
                  {day.topics.map((topic, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-sm text-gray-700">
                      <div className="mt-1.5 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-blue-600" />
                      <span>{topic}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-gray-500">休みの日として設定されています。</p>
              )}
            </>
          )}
        </Card>
      ))}
    </div>
  );
}
