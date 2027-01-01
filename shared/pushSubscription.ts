import { ECDH } from "node:crypto";

// 新しい配信事業者を追加するときは実際の購読URLのホストとパスを確認する。
const providers = new Map([
  ["fcm.googleapis.com", ["/fcm/send/", "/wp/"]],
  ["updates.push.services.mozilla.com", ["/wpush/v1/", "/wpush/v2/"]],
  ["web.push.apple.com", ["/"]],
]);

function allowedEndpoint(endpoint: string): boolean {
  if (endpoint.length > 2048 || /[\s\\#]/.test(endpoint)) return false;
  const url = URL.canParse(endpoint) ? new URL(endpoint) : null;
  if (!url || url.protocol !== "https:" || url.username || url.password || url.port) return false;
  const prefixes = providers.get(url.hostname)
    ?? (url.hostname.endsWith(".notify.windows.com") ? ["/wpush/v2/", "/wpush/v1/"] : []);
  return prefixes.some((prefix) => url.pathname.startsWith(prefix) && url.pathname.length > prefix.length);
}

// Buffer の寛容なデコードで壊れた鍵を受理しないよう、再エンコードして照合する。
function validKey(value: unknown, bytes: number): value is string {
  if (typeof value !== "string" || value.length !== Math.ceil(bytes * 4 / 3)) return false;
  const decoded = Buffer.from(value, "base64url");
  return decoded.length === bytes && decoded.toString("base64url") === value;
}

export function parseSubscription(value: unknown) {
  if (!value || typeof value !== "object" || !("endpoint" in value) || !("keys" in value)) return null;
  const { endpoint, keys } = value;
  if (typeof endpoint !== "string" || !allowedEndpoint(endpoint)) return null;
  if (!keys || typeof keys !== "object" || !("p256dh" in keys) || !("auth" in keys)) return null;
  const { p256dh, auth } = keys;
  if (!validKey(p256dh, 65) || !validKey(auth, 16)) return null;
  try {
    // 不正な公開鍵で配信バッチ全体が止まるのを防ぐ。
    const point = Buffer.from(p256dh, "base64url");
    if (point[0] !== 4) return null;
    ECDH.convertKey(point, "prime256v1");
  } catch {
    return null;
  }
  return { endpoint, keys: { p256dh, auth } };
}
