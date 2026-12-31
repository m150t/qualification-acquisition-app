import { APIConnectionTimeoutError, APIUserAbortError } from "openai";

export function resolveTimeoutMs(value: string | undefined, fallback: number): number {
  const ms = Number(value ?? fallback);
  return Number.isFinite(ms) ? Math.min(Math.max(ms, 1000), 60000) : fallback;
}

export function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const name = "name" in error ? error.name : undefined;
  return error instanceof APIUserAbortError || error instanceof APIConnectionTimeoutError ||
    name === "AbortError" || name === "TimeoutError";
}

// SDK が中断後も応答を返さない場合に備え、呼び出し元の待ち時間も制限する。
export async function withTimeout<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new DOMException("AI request timed out", "TimeoutError");
      reject(error);
      controller.abort(error);
    }, timeoutMs);
  });

  try {
    return await Promise.race([fn(controller.signal), deadline]);
  } finally {
    clearTimeout(timer);
  }
}
