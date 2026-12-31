import { test } from "node:test";
import assert from "node:assert/strict";
import { sessionResponse } from "../app/api/me/session.ts";

function request(authorization) {
  const headers = { "x-request-id": "client-input" };
  if (authorization) headers.authorization = authorization;
  return new Request("https://example.org/api/me?userId=other", { headers });
}

test("認証ヘッダーが不正なら検証関数を呼ばない", async () => {
  let calls = 0;
  for (const value of ["", "Basic foo", "Bearer", "Bearer a b", "Bearer a,b"]) {
    const response = await sessionResponse(request(value), async () => {
      calls++;
      return { sub: "user" };
    });
    assert.equal(response.status, 401);
    assert.equal(response.headers.get("www-authenticate"), "Bearer");
  }
  assert.equal(calls, 0);
});

test("検証済みの sub だけを返す", async () => {
  const response = await sessionResponse(request("bearer abc"), async token => {
    assert.equal(token, "abc");
    return { sub: "verified", email: "private" };
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { userId: "verified" });
  assert.match(response.headers.get("x-request-id"), /^[a-f0-9-]{36}$/);
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("検証失敗時に内部情報を返さない", async () => {
  for (const verify of [async () => { throw new Error("sensitive"); }, async () => ({ sub: "" })]) {
    const response = await sessionResponse(request("Bearer abc"), verify);
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: "unauthorized" });
  }
});

test("未設定なら認証を許可しない", async () => {
  assert.equal((await sessionResponse(request("Bearer abc"), null)).status, 503);
});
