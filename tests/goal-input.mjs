import assert from "node:assert/strict";
import { test } from "node:test";
import { goalInput, postponeInput } from "../apps/web/src/features/goal/server/input.ts";

const goal = {
  certCode: "sample",
  certName: "試験",
  examDate: "2028-02-29",
  weeklyHours: null,
  weeksUntilExam: 1,
  plan: [{ theme: "初日", tasks: ["復習"] }],
};

test("日報削除には明示的な true を要求する", () => {
  assert.equal(goalInput.parse(goal).resetReports, false);
  for (const resetReports of [true, false]) {
    assert.equal(goalInput.parse({ ...goal, resetReports }).resetReports, resetReports);
  }
  for (const resetReports of ["false", "true", 1, 0, {}, [], null]) {
    assert.equal(goalInput.safeParse({ ...goal, resetReports }).success, false);
  }
});

test("壊れた入力や空の計画で目標を置換しない", () => {
  for (const input of [null, [], {}, { resetReports: true }, { ...goal, plan: [] },
    { ...goal, plan: [null] }, { ...goal, plan: [{ tasks: [1] }] },
    { ...goal, examDate: "2027-02-29" }]) {
    assert.equal(goalInput.safeParse(input).success, false);
  }
});

test("旧形式の topics を保持し、送信された userId は取り込まない", () => {
  const plan = [{ topics: ["復習"] }];
  const result = goalInput.parse({ ...goal, userId: "someone", plan });
  assert.deepEqual(result.plan, plan);
  assert.equal("userId" in result, false);
});

test("延期日は暦上の日付に限定する", () => {
  assert.equal(postponeInput.parse({ date: " 2028-02-29 " }).date, "2028-02-29");
  for (const input of [null, {}, { date: "2026-02-29" }, { date: 1 }]) {
    assert.equal(postponeInput.safeParse(input).success, false);
  }
});
