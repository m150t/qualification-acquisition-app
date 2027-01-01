import assert from "node:assert/strict";
import { test } from "node:test";

test("旧DDBキーが残っていてもSDKの一時認証情報を使う", async (t) => {
  // 外部通信を避け、SDK の環境変数プロバイダーだけで解決する。
  const env = process.env;
  process.env = {
    DDB_ACCESS_KEY_ID: "legacy-id",
    DDB_SECRET_ACCESS_KEY: "legacy-secret",
    AWS_ACCESS_KEY_ID: "temporary-id",
    AWS_SECRET_ACCESS_KEY: "temporary-secret",
    AWS_SESSION_TOKEN: "temporary-token",
    AWS_EC2_METADATA_DISABLED: "true",
  };
  t.after(() => { process.env = env; });
  const { ddb } = await import("../apps/web/src/lib/dynamodb.ts");
  const credentials = await ddb.config.credentials();
  assert.equal(credentials.accessKeyId, "temporary-id");
  assert.equal(credentials.sessionToken, "temporary-token");
});
