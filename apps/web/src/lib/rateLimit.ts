const WINDOW_MS = 60_000;
const LIMIT = 10;
const MAX_USERS = 10_000;

// 同じプロセス内で、機能ごとに最後に許可した時刻の古い順に並べる。
const stores = {
  plan: new Map<string, number[]>(),
  feedback: new Map<string, number[]>(),
};

export function checkAiRateLimit(
  feature: keyof typeof stores,
  userId: string,
  requestId: string,
): Response | null {
  const store = stores[feature];
  const now = Date.now();
  const cutoff = now - WINDOW_MS;

  // 期限切れの利用者を先頭から除去し、全件走査や常駐タイマーを避ける。
  for (const [id, times] of store) {
    if (times[times.length - 1] > cutoff) break;
    store.delete(id);
  }

  // IP が変わっても同じ認証ユーザーには同じ上限を適用する。
  const recent = (store.get(userId) ?? []).filter(time => time > cutoff);
  if (recent.length >= LIMIT) return limited(requestId, recent[0] - cutoff);

  // 満杯でも既存の利用履歴を捨てず、最初に空きが出るまで待つ。
  if (!recent.length && store.size >= MAX_USERS) {
    const oldest = store.values().next().value;
    if (oldest) return limited(requestId, oldest[oldest.length - 1] - cutoff);
  }

  store.delete(userId);
  store.set(userId, [...recent, now]);
  return null;
}

function limited(requestId: string, waitMs: number): Response {
  const seconds = Math.max(1, Math.ceil(waitMs / 1000));
  return Response.json(
    { error: `rate limit exceeded (retry after ${seconds}s)`, requestId },
    { status: 429, headers: { "Retry-After": String(seconds), "Cache-Control": "no-store" } },
  );
}
