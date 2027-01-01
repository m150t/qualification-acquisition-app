import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { shiftStudyDate, studyDate } from "../apps/web/src/lib/studyDate.ts";

// 実際の生成サービスにテスト用の応答を渡し、外部 API には接続しない。
const client = "data:text/javascript," + encodeURIComponent(`
  export let create;
  export function respond(fn) { create = fn; }
  export async function createOpenAiClient() { return { chat: { completions: { create } } }; }
`);
const hooks = registerHooks({
  resolve(name, context, next) {
    if (name === "@/lib/ai/client") return next(client, context);
    if (name.startsWith("@/lib/")) return next(new URL("../apps/web/src/" + name.slice(2) + ".ts", import.meta.url).href, context);
    if (name.startsWith("./") && context.parentURL.includes("/goal/plan/server/")) return next(name + ".ts", context);
    return next(name, context);
  },
});
const { generatePlan } = await import("../apps/web/src/features/goal/plan/server/generatePlan.ts");
const { respond } = await import(client);
hooks.deregister();

const stage = { theme: "基礎", tasks: ["読む", "解く", "復習"] };
const answer = (content, reason = "stop") => ({ choices: [{ message: { content }, finish_reason: reason }] });
const generate = days => generatePlan({
  requestId: "test", userId: "sample",
  body: { goal: { certName: "資格", examDate: shiftStudyDate(studyDate(), days) } },
});

test("1日から366日まで1回の生成で連続した日付と課題を返す", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2028-01-01T00:00:00Z") });
  for (const days of [1, 14, 15, 31, 366]) {
    let calls = 0;
    respond(async req => {
      calls++;
      const schema = req.response_format.json_schema.schema.properties.plan;
      assert.equal(schema.minItems, Math.min(days, 14));
      assert.equal(schema.maxItems, schema.minItems);
      return answer(JSON.stringify({ plan: Array(schema.minItems).fill(stage) }));
    });
    const { plan } = await generate(days);
    assert.equal(calls, 1);
    assert.equal(plan.length, days);
    assert.deepEqual(plan.map(day => day.date), Array.from({ length: days }, (_, i) => shiftStudyDate(studyDate(), i)));
    assert.ok(plan.every(day => day.tasks.length > 0));
    if (days === 1) assert.deepEqual(plan[0].tasks, stage.tasks);
  }
});

test("空・欠落・途中切れ・不正な課題は502、タイムアウトは504になる", async () => {
  for (const text of ["", '{"plan":[]}', '{"plan":[', JSON.stringify({ plan: [stage] }),
    ...[[], [" "], [1], ["a".repeat(81)]].map(tasks => JSON.stringify({ plan: [stage, { ...stage, tasks }] }))]) {
    respond(async () => answer(text));
    assert.equal((await generate(2)).status, 502);
  }
  respond(async () => answer(JSON.stringify({ plan: [stage] }), "length"));
  assert.equal((await generate(1)).status, 502);
  respond(async () => { throw new DOMException("timeout", "TimeoutError"); });
  assert.equal((await generate(1)).status, 504);
});
