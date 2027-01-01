import assert from "node:assert/strict";
import { test } from "node:test";
import { log } from "../apps/web/src/lib/logger.ts";

test("本文と入れ子のメタデータから認証情報を除き、診断情報を残す", (t) => {
  const env = process.env;
  process.env = { ...env, DDB_ACCESS_KEY_ID: "sample-id", DDB_SECRET_ACCESS_KEY: "sample-secret",
    VAPID_PRIVATE_KEY: "sample-private" };
  t.after(() => { process.env = env; });
  const output = t.mock.method(console, "warn", () => {});
  const values = [{ authorization: "hidden", vapid_private_key: "hidden", DDB_ACCESS_KEY_ID: "hidden",
    note: "sample-secret", status: 503 }];
  values.push(values);
  log("warn", "sample-id sample-private DDB_SECRET_ACCESS_KEY=hidden", { values });
  const raw = output.mock.calls[0].arguments[0];
  assert.doesNotMatch(raw, /hidden|sample-/);
  const entry = JSON.parse(raw);
  assert.equal(entry.meta.values[0].status, 503);
  assert.equal(entry.meta.values[1], "[Circular]");
  assert.match(entry.msg, /REDACTED/);
});
