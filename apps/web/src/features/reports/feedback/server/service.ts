// ==================================================
// Reports/Feedback のユースケース層（service）
// ==================================================
import { hash8, log } from "@/lib/logger";
import { createOpenAiClient } from "@/lib/ai/client";
import { isAbortError, resolveTimeoutMs, withTimeout } from "@/lib/ai/timeout";
import type { ServiceError } from "@/lib/apiRouteHelpers";
import { findPlanDay } from "./goalPlanRepo";
import { buildFeedbackSystemPrompt, buildFeedbackUserPrompt } from "./prompt";

type FeedbackRequest = {
  date: string;
  content?: string;
  studyTime?: number | string | null;
  tasksCompleted?: number | string | null;
};

const MODEL = "gpt-4.1-mini";
const MAX_CONTENT_LENGTH = 4000;

function safeNumber(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

function badRequest(msg: string): ServiceError {
  return { status: 400, error: msg };
}

export async function generateFeedback(params: {
  requestId: string;
  userId: string;
  input: FeedbackRequest;
}) {
  const { requestId, userId, input } = params;

  const date = String(input?.date ?? "").trim();
  const content = String(input?.content ?? "").trim();
  const studyTime = safeNumber(input?.studyTime);
  const tasksCompleted = safeNumber(input?.tasksCompleted);

  if (!date) return badRequest("date is required");
  if (content.length > MAX_CONTENT_LENGTH) return badRequest("content is too long");
  const normalizedContent = content || "（メモ入力なし）";

  log("info", "feedback input", {
    requestId,
    userIdHash: hash8(userId),
    date,
    studyTime,
    tasksCompleted,
    contentLen: normalizedContent.length,
  });

  // --- plan 取得（無くても動く）
  const planDay = await findPlanDay({ userId, date, requestId });
  const plannedTasks = planDay?.tasks?.length ?? 0;

  // plannedTasks=0 のときは null（0除算防止）でOK。UI表示もしない方針OK。
  const completionRate =
    plannedTasks > 0 && tasksCompleted != null
      ? Math.min(1, Math.max(0, tasksCompleted / plannedTasks))
      : null;

  const system = buildFeedbackSystemPrompt();
  const user = buildFeedbackUserPrompt({
    date,
    content: normalizedContent,
    studyTime,
    tasksCompleted,
    planDay,
    completionRate,
  });

  // タイムアウトは短めでOK（UX優先）
  const timeoutMs = resolveTimeoutMs(process.env.FEEDBACK_API_TIMEOUT_MS, 8000);

  try {
    const client = await createOpenAiClient();
    const completion = await withTimeout(
      (signal) =>
        client.chat.completions.create(
          {
            model: MODEL,
            max_completion_tokens: 240,
            messages: [
              { role: "system", content: system },
              { role: "user", content: user },
            ],
          },
          { signal },
        ),
      timeoutMs,
    );

    const commentText = completion.choices?.[0]?.message?.content?.trim() ?? "";
    if (!commentText) {
      log("warn", "feedback empty completion", {
        requestId,
        userIdHash: hash8(userId),
        date,
        finishReason: completion.choices?.[0]?.finish_reason,
        model: completion.model,
      });
      return { comment: "コメントを取得できませんでした（AI応答が空でした）。" };
    }

    log("info", "feedback success", {
      requestId,
      userIdHash: hash8(userId),
      date,
      chars: commentText.length,
      hasPlan: Boolean(planDay),
    });

    return { comment: commentText };
  } catch (e) {
    // タイムアウトは “失敗” 扱いにしない（200で固定文返し）
    if (isAbortError(e)) {
      return { comment: "今日はここまででも十分！次は計画と照らして1点だけ復習しよう。" };
    }

    log("error", "feedback error", { requestId, userIdHash: hash8(userId), errorType: e instanceof Error ? e.name : "unknown" });
    return { status: 500, error: "AIコメント生成に失敗しました" } satisfies ServiceError;
  }
}
