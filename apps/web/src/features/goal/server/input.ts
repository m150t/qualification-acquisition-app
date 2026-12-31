import { z } from "zod";

const planDay = z.object({
  theme: z.string().optional(),
  tasks: z.array(z.string()).optional(),
  topics: z.array(z.string()).optional(),
}).refine(day => day.tasks !== undefined || day.topics !== undefined);

// 保存は目標全体の置換。日報の初期化は明示的な真偽値だけで受け付ける。
export const goalInput = z.object({
  certCode: z.string().trim().min(1),
  certName: z.string().trim().min(1),
  examDate: z.iso.date(),
  weeklyHours: z.number().nullable(),
  weeksUntilExam: z.number().nullable(),
  plan: z.array(planDay).min(1),
  resetReports: z.boolean().default(false),
});

export const postponeInput = z.object({ date: z.string().trim().pipe(z.iso.date()) });
