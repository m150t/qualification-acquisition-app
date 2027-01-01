import assert from "node:assert/strict";
import { test } from "node:test";
import { deleteStudyData } from "../apps/web/src/features/dashboard/deleteStudyData.ts";

test("合格時の削除は認証付きの目標 API 一回で完了する", async t => {
  const headers = { Authorization: "Bearer sample" };
  const send = t.mock.method(globalThis, "fetch", async () => Response.json({ ok: true }));
  await deleteStudyData(headers);
  assert.equal(send.mock.callCount(), 1);
  assert.deepEqual(send.mock.calls[0].arguments, [
    "/api/goals", { method: "DELETE", headers, redirect: "error" },
  ]);
});

test("失敗や成功未確認のときは日報の追加削除を試みず呼び出し元に伝える", async t => {
  const send = t.mock.method(globalThis, "fetch");
  for (const respond of [
    () => new Response(null, { status: 401 }),
    () => new Response(null, { status: 500 }),
    () => Response.json({ ok: false }),
    () => new Response("not json"),
    () => { throw new Error("offline"); },
  ]) {
    send.mock.mockImplementation(respond);
    await assert.rejects(deleteStudyData({}));
    assert.equal(send.mock.callCount(), 1);
    send.mock.resetCalls();
  }
});
