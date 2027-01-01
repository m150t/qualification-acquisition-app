import assert from "node:assert/strict";
import { test } from "node:test";
import { DynamoDBDocumentClient, QueryCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { registerHooks } from "node:module";
import { createECDH, randomBytes } from "node:crypto";
import { parseSubscription } from "../shared/pushSubscription.ts";

// Node の直接実行時だけ、バンドラーが補う拡張子を解決する。
const hooks = registerHooks({
  resolve(specifier, context, next) {
    return next(specifier.endsWith("/shared/pushSubscription") ? specifier + ".ts" : specifier, context);
  },
});
const { handler } = await import("../amplify/functions/send-study-reminders/handler.ts");
hooks.deregister();

const now = new Date("2026-01-01T15:01:00Z");
const plan = [{ date: "2026-01-02", tasks: ["task"] }];
const goal = { userId: "sample", plan, pushSubscriptions: [{ endpoint: "https://example.invalid", keys: {} }] };
const cursor = { userId: "cursor" };

test("購読のない目標を除外し、次のページの日本時間の予定も調べる", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now });
  const calls = [];
  t.mock.method(DynamoDBDocumentClient.prototype, "send", (command) => {
    const input = command.input;
    if (command instanceof ScanCommand) {
      calls.push("scan");
      if (!input.ExclusiveStartKey) return { Items: [{ ...goal, pushSubscriptions: [] }], LastEvaluatedKey: cursor };
      assert.deepEqual(input.ExclusiveStartKey, cursor);
      return { Items: [goal] };
    }
    assert.ok(command instanceof QueryCommand);
    calls.push(input.ExpressionAttributeValues[":date"]);
    return { Items: [{ studyTime: 1 }] };
  });
  assert.deepEqual(await handler(), { sent: 0, removed: 0 });
  assert.deepEqual(calls, ["scan", "scan", "2026-01-02#"]);
});

test("空ページの次にある最新日報が完了なら配信しない", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now });
  let queries = 0;
  t.mock.method(DynamoDBDocumentClient.prototype, "send", (command) => {
    if (command instanceof ScanCommand) return { Items: [goal] };
    assert.ok(command instanceof QueryCommand);
    queries++;
    assert.equal(command.input.ScanIndexForward, false);
    assert.equal(command.input.Limit, 1);
    if (queries === 1) return { Items: [], LastEvaluatedKey: cursor };
    assert.deepEqual(command.input.ExclusiveStartKey, cursor);
    assert.equal(queries, 2);
    return { Items: [{ taskStatuses: { task: true } }], LastEvaluatedKey: { userId: "next" } };
  });
  assert.deepEqual(await handler(), { sent: 0, removed: 0 });
  assert.equal(queries, 2);
});

test("未実施が続いても当日の日報を二重取得しない", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now });
  const dates = [];
  const days = ["2026-01-02", "2026-01-01", "2025-12-31"];
  const noDelivery = new Error("stop before delivery");
  t.mock.method(DynamoDBDocumentClient.prototype, "send", (command) => {
    if (command instanceof ScanCommand) {
      return { Items: [{ ...goal, plan: days.map(date => ({ date, topics: ["topic"] })) }] };
    }
    assert.equal(command.input.ExclusiveStartKey, undefined);
    dates.push(command.input.ExpressionAttributeValues[":date"]);
    if (dates.length === 3) throw noDelivery;
    return { Items: [{ studyTime: 0 }], LastEvaluatedKey: cursor };
  });
  await assert.rejects(handler(), noDelivery);
  assert.deepEqual(dates, days.map(date => date + "#"));
});

const device = createECDH("prime256v1");
const keys = { p256dh: device.generateKeys().toString("base64url"), auth: randomBytes(16).toString("base64url") };
const endpoint = "https://fcm.googleapis.com/fcm/send/sample";

test("許可した配信先と正しい形式の鍵だけを受け付ける", () => {
  for (const url of [endpoint, "https://updates.push.services.mozilla.com/wpush/v2/sample",
    "https://web.push.apple.com/sample", "https://wns2-test.notify.windows.com/wpush/v2/sample"]) {
    assert.deepEqual(parseSubscription({ endpoint: url, keys }), { endpoint: url, keys });
  }
  for (const url of ["https://example.invalid/send", "http://fcm.googleapis.com/fcm/send/sample",
    "https://fcm.googleapis.com.invalid/fcm/send/sample", "https://user@fcm.googleapis.com/fcm/send/sample",
    "https://fcm.googleapis.com:8443/fcm/send/sample", endpoint + "#fragment", endpoint + "x".repeat(2048)]) {
    assert.equal(parseSubscription({ endpoint: url, keys }), null);
  }
  for (const invalid of [null, {}, { ...keys, auth: "bad" }, { ...keys, p256dh: Buffer.alloc(65, 4).toString("base64url") }]) {
    assert.equal(parseSubscription({ endpoint, keys: invalid }), null);
  }
});

test("保存済みの不正な宛先を飛ばし、通信失敗後も次の端末に配信する", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now });
  const vapid = createECDH("prime256v1");
  const env = process.env;
  process.env = { ...env, VAPID_PUBLIC_KEY: vapid.generateKeys().toString("base64url"),
    VAPID_PRIVATE_KEY: vapid.getPrivateKey().toString("base64url") };
  t.after(() => { process.env = env; });
  const pushSubscriptions = [{ endpoint: "https://example.invalid/send", keys },
    { endpoint, keys: { ...keys, endpoint: "https://example.invalid/send" } }, { endpoint: endpoint + "2", keys }];
  t.mock.method(DynamoDBDocumentClient.prototype, "send", (command) => {
    if (command instanceof ScanCommand) return { Items: [{ ...goal, pushSubscriptions }] };
    assert.ok(command instanceof QueryCommand);
    return { Items: [] };
  });
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push(url);
    assert.equal(options.redirect, "error");
    assert.ok(options.signal instanceof AbortSignal);
    if (calls.length === 1) throw new DOMException("timeout", "TimeoutError");
    return new Response(null, { status: 201 });
  });
  assert.deepEqual(await handler(), { sent: 1, removed: 0 });
  assert.deepEqual(calls, [endpoint, endpoint + "2"]);
});
