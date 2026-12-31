import assert from "node:assert/strict";
import { test } from "node:test";
import { batchDelete } from "../apps/web/src/lib/batchDelete.ts";

test("空の一覧では呼び出さず、26件は25件と1件に分割する", async () => {
  const sizes = [];
  const client = { send: async command => {
    sizes.push(command.input.RequestItems.reports.length);
    return {};
  } };
  assert.equal(await batchDelete(client, "reports", []), 0);
  const keys = Array.from({ length: 26 }, (_, id) => ({ id: String(id) }));
  assert.equal(await batchDelete(client, "reports", keys), 26);
  assert.deepEqual(sizes, [25, 1]);
});

test("未処理分だけ再送し、再送を削除件数に加算しない", async () => {
  const calls = [];
  const client = { send: async command => {
    const items = command.input.RequestItems.reports;
    calls.push(items.map(item => item.DeleteRequest.Key.id));
    return calls.length === 1 ? { UnprocessedItems: { reports: [items[1]] } } : {};
  } };
  assert.equal(await batchDelete(client, "reports", [{ id: "a" }, { id: "b" }]), 2);
  assert.deepEqual(calls, [["a", "b"], ["b"]]);
});

test("5回試しても未処理なら成功を返さない", async () => {
  let calls = 0;
  const client = { send: async command => {
    calls++;
    return { UnprocessedItems: command.input.RequestItems };
  } };
  await assert.rejects(batchDelete(client, "reports", [{ id: "a" }]), /incomplete/);
  assert.equal(calls, 5);
});
