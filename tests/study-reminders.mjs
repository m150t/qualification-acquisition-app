import assert from "node:assert/strict";
import { test } from "node:test";
import { DynamoDBDocumentClient, QueryCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { handler } from "../amplify/functions/send-study-reminders/handler.ts";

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

test("日報の次ページに完了記録があれば配信せず、以降のページも読まない", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now });
  let queries = 0;
  t.mock.method(DynamoDBDocumentClient.prototype, "send", (command) => {
    if (command instanceof ScanCommand) return { Items: [goal] };
    assert.ok(command instanceof QueryCommand);
    queries++;
    if (queries === 1) return { Items: [{ studyTime: 0 }], LastEvaluatedKey: cursor };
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
    dates.push(command.input.ExpressionAttributeValues[":date"]);
    if (dates.length === 3) throw noDelivery;
    return { Items: [] };
  });
  await assert.rejects(handler(), noDelivery);
  assert.deepEqual(dates, days.map(date => date + "#"));
});
