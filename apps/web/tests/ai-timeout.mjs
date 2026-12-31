import assert from "node:assert/strict";
import { test } from "node:test";
import { APIConnectionTimeoutError, APIUserAbortError } from "openai";
import { isAbortError, resolveTimeoutMs, withTimeout } from "../src/lib/ai/timeout.ts";

test("タイムアウト設定の既定値と範囲を守る", () => {
  assert.equal(resolveTimeoutMs(undefined, 8000), 8000);
  assert.equal(resolveTimeoutMs("invalid", 30000), 30000);
  assert.equal(resolveTimeoutMs("0", 8000), 1000);
  assert.equal(resolveTimeoutMs("120000", 8000), 60000);
});

test("SDK の中断とタイムアウトを通常の例外から区別する", () => {
  for (const error of [new APIConnectionTimeoutError(), new APIUserAbortError(), new DOMException("", "AbortError")]) {
    assert.equal(isAbortError(error), true);
  }
  assert.equal(isAbortError(new Error("aborted transaction")), false);
  assert.equal(isAbortError(null), false);
});

test("処理が中断に応じなくても呼び出し元は待ち続けない", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let signal;
  const result = withTimeout(s => {
    signal = s;
    return new Promise(() => {});
  }, 1000);
  t.mock.timers.tick(1000);
  await assert.rejects(result, isAbortError);
  assert.equal(signal.aborted, true);
});

test("正常終了と通常の失敗をそのまま返し、期限後も中断しない", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const signal = await withTimeout(async s => s, 1000);
  const failure = new Error("failed");
  await assert.rejects(withTimeout(async () => { throw failure; }, 1000), failure);
  t.mock.timers.tick(1000);
  assert.equal(signal.aborted, false);
});
