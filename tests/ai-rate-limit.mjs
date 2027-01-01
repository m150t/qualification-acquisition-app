import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { checkAiRateLimit } from "../apps/web/src/lib/rateLimit.ts";

// 認証と生成処理を置き換え、実際の POST が上限超過時に生成処理を呼ばないことを確認する。
const fake = `data:text/javascript,${encodeURIComponent(`
  export const NextResponse = Response;
  export const requireAuth = async req => req.user;
  export const calls = [];
  export function generatePlan() { calls.push("plan"); return {}; }
  export function generateFeedback() { calls.push("feedback"); return {}; }
`)}`;
const hooks = registerHooks({
  resolve(name, context, next) {
    if (name === "next/server" || name === "@/lib/authServer" || name.startsWith("@/features/")) {
      return next(fake, context);
    }
    if (name.startsWith("@/lib/")) {
      return next(new URL("../apps/web/src/" + name.slice(2) + ".ts", import.meta.url).href, context);
    }
    return next(name, context);
  },
});
const { calls } = await import(fake);
const { POST: plan } = await import("../apps/web/src/app/api/plan/route.ts");
const { POST: feedback } = await import("../apps/web/src/app/api/feedback/route.ts");
hooks.deregister();

test("認証後に機能別・本人別に数え、拒否時は本文を読まず生成もしない", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  const json = t.mock.fn(async () => ({}));
  const headers = new Headers({ "x-request-id": "sample" });
  const req = { user: { userId: "a" }, headers, json };
  for (const post of [plan, feedback]) {
    assert.equal((await post({ ...req, user: null })).status, 401);
    const before = calls.length;
    for (let i = 0; i < 10; i++) {
      headers.set("x-forwarded-for", "192.0.2." + i);
      assert.equal((await post(req)).status, 200);
      t.mock.timers.tick(100);
    }
    const denied = await post(req);
    assert.equal(denied.status, 429);
    assert.equal(denied.headers.get("Retry-After"), "59");
    assert.equal((await denied.json()).requestId, "sample");
    assert.equal(calls.length, before + 10);
    assert.equal(json.mock.callCount(), calls.length);
    assert.equal((await post({ ...req, user: { userId: "b" } })).status, 200);
    t.mock.timers.tick(58_999);
    assert.equal((await post(req)).headers.get("Retry-After"), "1");
    t.mock.timers.tick(1);
    assert.equal((await post(req)).status, 200);
    assert.equal((await post(req)).status, 429);
  }
});

test("履歴の上限では既存枠を保護し、期限が過ぎたら新規利用を受け付ける", t => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const check = id => checkAiRateLimit("plan", String(id), "sample");
  for (let i = 0; i < 10_000; i++) assert.equal(check(i), null);
  assert.equal(check(10_000).status, 429);
  assert.equal(check(1), null);
  t.mock.timers.tick(60_000);
  assert.equal(check(10_000), null);
});
