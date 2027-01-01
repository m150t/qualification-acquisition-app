import crypto from "crypto";
import type { NextRequest } from "next/server";
import outputs from "../../amplify_outputs.json";

const REGION = outputs.auth.aws_region;
const USER_POOL_ID = outputs.auth.user_pool_id;
const CLIENT_ID = outputs.auth.user_pool_client_id;

const ISSUER = `https://cognito-idp.${REGION}.amazonaws.com/${USER_POOL_ID}`;
const JWKS_URL = `${ISSUER}/.well-known/jwks.json`;
const JWKS_TTL_MS = 6 * 60 * 60 * 1000;

type Jwk = {
  kid: string;
  kty: string;
  alg?: string;
  use?: string;
  n: string;
  e: string;
};

type JwtPayload = {
  sub: string;

  // Cognito
  client_id?: string;
  iss?: string;
  exp?: number;
  token_use?: "id" | "access";

  email?: string;
  "cognito:username"?: string;
};

export type AuthResult = {
  userId: string;
  username?: string;
  email?: string;
  tokenUse: "access";
};

type JwksCache = {
  keys: Jwk[];
  fetchedAt: number;
};

let jwksCache: JwksCache | null = null;

function base64UrlDecode(input: string): Buffer {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLength = 4 - (normalized.length % 4 || 4);
  const padded = normalized + "=".repeat(padLength);
  return Buffer.from(padded, "base64");
}

// 未知の kid が続いても、同一プロセスからの取得頻度を制限する。
const REFRESH_INTERVAL_MS = 10_000;
let nextRefreshAt = 0;
let pending: Promise<Jwk[]> | undefined;

async function refreshJwks(): Promise<Jwk[]> {
  const res = await fetch(JWKS_URL, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(3000),
  });
  if (!res.ok) throw new Error("failed to fetch jwks");
  const data = (await res.json()) as { keys?: Jwk[] };
  const keys = Array.isArray(data.keys) ? data.keys.filter(key =>
    key?.kty === "RSA" && typeof key.kid === "string" &&
    typeof key.n === "string" && typeof key.e === "string" &&
    (key.alg === undefined || key.alg === "RS256") &&
    (key.use === undefined || key.use === "sig")
  ) : [];
  if (!keys.length) throw new Error("invalid jwks");
  jwksCache = { keys, fetchedAt: Date.now() };
  return keys;
}

async function loadJwks(kid: string): Promise<Jwk[]> {
  const now = Date.now();
  // 更新中でも有効な既知の鍵は利用し、期限切れの鍵には戻さない。
  if (jwksCache && now - jwksCache.fetchedAt < JWKS_TTL_MS &&
      jwksCache.keys.some(key => key.kid === kid)) return jwksCache.keys;
  if (pending) return pending;
  if (now < nextRefreshAt) throw new Error("jwks refresh limited");
  nextRefreshAt = now + REFRESH_INTERVAL_MS;
  pending = refreshJwks().finally(() => { pending = undefined; });
  return pending;
}

function assertBasicClaims(payload: JwtPayload) {
  if (payload.iss !== ISSUER) throw new Error("invalid issuer");
  if (typeof payload.sub !== "string" || !payload.sub.trim()) throw new Error("invalid subject");
  if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) throw new Error("invalid expiry");
  if (Date.now() >= payload.exp * 1000) throw new Error("token expired");

  // API は対象アプリ向けに発行されたアクセストークンだけを受け付ける。
  if (payload.token_use !== "access") throw new Error("invalid token use");
  if (payload.client_id !== CLIENT_ID) throw new Error("invalid client_id");
}

async function verifyJwt(token: string): Promise<JwtPayload> {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("invalid token");

  const [headerB64, payloadB64, signatureB64] = parts;

  const header = JSON.parse(base64UrlDecode(headerB64).toString("utf8")) as {
    kid?: string;
    alg?: string;
  };
  const payload = JSON.parse(base64UrlDecode(payloadB64).toString("utf8")) as JwtPayload;

  if (header.alg !== "RS256") throw new Error("unsupported alg");
  if (typeof header.kid !== "string" || !header.kid) throw new Error("kid missing");

  assertBasicClaims(payload);

  const jwks = await loadJwks(header.kid);
  const key = jwks.find((k) => k.kid === header.kid);
  if (!key) throw new Error("key not found");

  const publicKey = crypto.createPublicKey({ key, format: "jwk" });

  const verifier = crypto.createVerify("RSA-SHA256");
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  const signature = base64UrlDecode(signatureB64);
  const ok = verifier.verify(publicKey, signature);
  if (!ok) throw new Error("invalid signature");

  // 公開鍵の取得中に期限を過ぎた場合も拒否する。
  assertBasicClaims(payload);
  return payload;
}

export async function requireAuth(req: NextRequest): Promise<AuthResult | null> {
  const header = req.headers.get("authorization") ?? "";
  const match = header.match(/^Bearer +([^\s,]+)$/i);
  if (!match) return null;

  try {
    const payload = await verifyJwt(match[1]);

    return {
      userId: payload.sub,
      username: payload["cognito:username"],
      email: payload.email,
      tokenUse: "access",
    };
  } catch {
    return null;
  }
}
