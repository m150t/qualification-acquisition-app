import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

// Node 単体でも Next.js と同じ lib ディレクトリを参照する。
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "./repo") return next("./repo.ts", context);
    if (specifier.startsWith("@/lib/")) {
      return next(new URL("../apps/web/src/" + specifier.slice(2) + ".ts", import.meta.url).href, context);
    }
    return next(specifier, context);
  },
});
const { ddb } = await import("../apps/web/src/lib/dynamodb.ts");
const { listReports } = await import("../apps/web/src/features/reports/server/repo.ts");
const { saveReport, patchAiComment } = await import("../apps/web/src/features/reports/server/service.ts");
hooks.deregister();

test("空ページをまたいで本人の日報を新しい順に取得する", async t => {
  const newest = { userId: "sample", date: "2026-01-02#a" };
  const older = { userId: "sample", date: "2026-01-01#b" };
  const cursor = { userId: "sample", date: "2026-01-02#0" };
  const pages = [
    { Items: [newest], LastEvaluatedKey: newest },
    { Items: [], LastEvaluatedKey: cursor },
    { Items: [older] },
  ];
  const keys = [];
  t.mock.method(ddb, "send", async ({ input }) => {
    assert.equal(input.ScanIndexForward, false);
    assert.deepEqual(input.ExpressionAttributeValues, { ":uid": "sample" });
    keys.push(input.ExclusiveStartKey);
    return pages.shift();
  });
  assert.deepEqual(await listReports("sample"), [newest, older]);
  assert.deepEqual(keys, [undefined, newest, cursor]);
});

test("次ページが失敗したら不完全な一覧を返さない", async t => {
  t.mock.method(ddb, "send", async ({ input }) => {
    if (input.ExclusiveStartKey) throw new Error("offline");
    return { LastEvaluatedKey: { userId: "sample", date: "2026-01-02#a" } };
  });
  await assert.rejects(listReports("sample"), /offline/);
});

const user = { userId: "sample", requestId: "test" };
const date = "2026-01-02";

test("AI 応答は同日の別の記録ではなく保存した日報に反映する", async t => {
  const calls = [];
  t.mock.method(ddb, "send", async command => { calls.push(command.input); return {}; });
  const saved = await saveReport({ ...user, body: { date, content: "学習" } });
  assert.ok(saved.savedAt);
  const result = await patchAiComment({
    ...user, body: { date, savedAt: saved.savedAt, userId: "other", aiComment: "復習" },
  });
  assert.equal(result.ok, true);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].Key, { userId: user.userId, date: calls[0].Item.date });
  assert.equal(calls[1].ConditionExpression, "attribute_exists(userId)");
});

test("不正な保存時刻では書き込まず、削除済みなら404を返す", async t => {
  const send = t.mock.method(ddb, "send", async () => {
    throw Object.assign(new Error(), { name: "ConditionalCheckFailedException" });
  });
  const patch = savedAt => patchAiComment({ ...user, body: { date, savedAt, aiComment: "確認" } });
  assert.equal((await patch("invalid")).status, 400);
  assert.equal(send.mock.callCount(), 0);
  assert.equal((await patch("2026-01-02T08:00:00.000Z")).status, 404);
});

test("旧形式は同日の最新キーを検索して更新する", async t => {
  const key = { userId: user.userId, date: date + "#latest" };
  const send = t.mock.method(ddb, "send", async () => ({ Items: [key] }));
  const result = await patchAiComment({ ...user, body: { date, aiComment: "確認" } });
  assert.equal(result.ok, true);
  assert.equal(send.mock.calls[0].arguments[0].input.Limit, 1);
  assert.deepEqual(send.mock.calls[1].arguments[0].input.Key, key);
});
