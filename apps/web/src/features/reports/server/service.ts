// ==================================================
// Reports のユースケース層（service）
// ==================================================

import { parseStudyDate } from "@/lib/studyDate";
import { hash8, log } from "@/lib/logger";
import {
  deleteAllReports,
  findLatestReportKeyByReportDate,
  listReports,
  putReport,
  updateAiComment,
} from "./repo";

const MAX_CONTENT_LENGTH = 4000;
const MAX_TASKS_TRACKED = 100;
const MAX_DATE_LENGTH = 20;

export type ServiceError = { status: number; error: string };

// ----------------------
// helpers
// ----------------------
function safeNumber(value: unknown): number | null {
  // NOTE: " " は Number("") = 0 になる。嫌なら trim空をnullにする
  const n = typeof value === "string" ? Number(value) : value;
  if (typeof n === "number" && Number.isFinite(n)) return n;
  return null;
}

function validateReportDate(date: unknown): string | ServiceError {
  const d = String(date ?? "").trim();
  if (!d) return { status: 400, error: "date is required" };
  if (d.length > MAX_DATE_LENGTH) return { status: 400, error: "date is too long" };
  if (!parseStudyDate(d)) return { status: 400, error: "date must be YYYY-MM-DD" };
  return d;
}

function validateAiComment(aiComment: unknown): string | ServiceError {
  const c = String(aiComment ?? "");
  if (!c) return { status: 400, error: "aiComment is required" };
  if (c.length > MAX_CONTENT_LENGTH) return { status: 400, error: "aiComment is too long" };
  return c;
}

function validateNonNegative(name: string, value: number | null): ServiceError | null {
  if (value == null) return null;
  if (value < 0) return { status: 400, error: `${name} must be >= 0` };
  return null;
}

// ----------------------
// usecases
// ----------------------
type ReportRequestBody = {
  savedAt?: unknown;
  date?: unknown;
  studyTime?: unknown;
  tasksCompleted?: unknown;
  content?: unknown;
  taskStatuses?: unknown;
  aiComment?: unknown;
};

function asReportRequestBody(body: unknown): ReportRequestBody {
  return body && typeof body === "object" ? body : {};
}

export async function saveReport(params: { userId: string; body: unknown; requestId: string }) {
  const { userId, body, requestId } = params;
  const input = asReportRequestBody(body);

  const reportDateOrErr = validateReportDate(input.date);
  if (typeof reportDateOrErr !== "string") return reportDateOrErr;
  const reportDate = reportDateOrErr;

  const studyTime = safeNumber(input.studyTime);
  const tasksCompleted = safeNumber(input.tasksCompleted);

  const stErr = validateNonNegative("studyTime", studyTime);
  if (stErr) return stErr;

  const tcErr = validateNonNegative("tasksCompleted", tasksCompleted);
  if (tcErr) return tcErr;

  const content = String(input.content ?? "").slice(0, MAX_CONTENT_LENGTH).trim();

  const rawStatuses = input.taskStatuses;
  let taskStatuses: Record<string, boolean> | null = null;
  if (rawStatuses != null) {
    if (typeof rawStatuses !== "object" || Array.isArray(rawStatuses)) {
      return { status: 400, error: "taskStatuses must be an object" } satisfies ServiceError;
    }
    const entries = Object.entries(rawStatuses).slice(0, MAX_TASKS_TRACKED);
    taskStatuses = {};
    for (const [k, v] of entries) {
      const key = String(k).slice(0, 200).trim();
      if (!key) continue;
      if (typeof v !== "boolean") {
        return { status: 400, error: "taskStatuses values must be boolean" } satisfies ServiceError;
      }
      taskStatuses[key] = v;
    }
  }

  const savedAt = new Date().toISOString();

  try {
    await putReport({
      userId,
      date: `${reportDate}#${savedAt}`,
      reportDate,
      studyTime,
      tasksCompleted,
      content,
      taskStatuses,
      aiComment: typeof input.aiComment === "string" ? input.aiComment : null,
      savedAt,
    });

    log("info", "reports post success", {
      requestId,
      userIdHash: hash8(userId),
      date: reportDate,
      hasAiComment: Boolean(input.aiComment),
    });

    return { ok: true, requestId, savedAt };
  } catch (e) {
    log("error", "reports post error", { requestId, userIdHash: hash8(userId), error: String(e) });
    return { status: 500, error: "failed to save report" } satisfies ServiceError;
  }
}

export async function getReports(params: { userId: string; requestId: string }) {
  const { userId, requestId } = params;

  try {
    const items = await listReports(userId);

    const reports = items.map((item) => {
      const baseDate =
        typeof item.reportDate === "string"
          ? item.reportDate
          : typeof item.date === "string"
            ? item.date.split("#")[0] ?? item.date
            : "";

      // NOTE: 互換のため date は YYYY-MM-DD に寄せる
      // 将来のために rawDate も残しておく（不要なら消してOK）
      const rawDate = typeof item.date === "string" ? item.date : undefined;

      return { ...item, date: baseDate, rawDate };
    });

    log("info", "reports get success", {
      requestId,
      userIdHash: hash8(userId),
      reportCount: reports.length,
    });

    return { reports, requestId };
  } catch (e) {
    log("error", "reports get error", { requestId, userIdHash: hash8(userId), error: String(e) });
    return { status: 500, error: "failed to load reports" } satisfies ServiceError;
  }
}

export async function clearReports(params: { userId: string; requestId: string }) {
  const { userId, requestId } = params;

  try {
    const deleted = await deleteAllReports(userId);

    log("info", "reports delete success", {
      requestId,
      userIdHash: hash8(userId),
      deleted,
    });

    return { ok: true, requestId };
  } catch (e) {
    log("error", "reports delete error", { requestId, userIdHash: hash8(userId), error: String(e) });
    return { status: 500, error: "failed to delete reports" } satisfies ServiceError;
  }
}

export async function patchAiComment(params: { userId: string; body: unknown; requestId: string }) {
  const { userId, body, requestId } = params;
  const input = asReportRequestBody(body);

  const reportDateOrErr = validateReportDate(input.date);
  if (typeof reportDateOrErr !== "string") {
    log("warn", "reports patch validation error", {
      requestId,
      userIdHash: hash8(userId),
      reason: reportDateOrErr.error,
    });
    return reportDateOrErr;
  }
  const reportDate = reportDateOrErr;

  const { savedAt } = input;
  if (savedAt !== undefined && (
    typeof savedAt !== "string" ||
    !Number.isFinite(Date.parse(savedAt)) ||
    new Date(savedAt).toISOString() !== savedAt
  )) {
    return { status: 400, error: "invalid savedAt" } satisfies ServiceError;
  }

  const aiCommentOrErr = validateAiComment(input.aiComment);
  if (typeof aiCommentOrErr !== "string") {
    log("warn", "reports patch validation error", {
      requestId,
      userIdHash: hash8(userId),
      date: reportDate,
      reason: aiCommentOrErr.error,
    });
    return aiCommentOrErr;
  }
  const aiComment = aiCommentOrErr;

  // 本文そのものはログに出さず、長さだけを記録して個人情報混入を防ぐ。
  log("info", "reports patch input", {
    requestId,
    userIdHash: hash8(userId),
    date: reportDate,
    aiCommentLength: aiComment.length,
  });

  try {
    // 旧クライアントだけは従来通り同日の最新記録に反映する。
    const key = savedAt === undefined
      ? await findLatestReportKeyByReportDate(userId, reportDate)
      : { userId, date: `${reportDate}#${savedAt}` };
    if (!key) {
      log("warn", "reports patch target not found", {
        requestId,
        userIdHash: hash8(userId),
        date: reportDate,
      });
      return { status: 404, error: "report not found" } satisfies ServiceError;
    }

    await updateAiComment(key, aiComment);

    log("info", "reports patch success", {
      requestId,
      userIdHash: hash8(userId),
      date: reportDate,
      aiCommentLength: aiComment.length,
    });

    return { ok: true, requestId };
  } catch (e) {
    if (e instanceof Error && e.name === "ConditionalCheckFailedException") {
      return { status: 404, error: "report not found" } satisfies ServiceError;
    }
    log("error", "reports patch error", { requestId, userIdHash: hash8(userId), date: reportDate, error: String(e) });
    return { status: 500, error: "failed to update report" } satisfies ServiceError;
  }
}
