import assert from "node:assert/strict";
import { test } from "node:test";
import { daysBetween, getPlanWindow, parseStudyDate, shiftStudyDate, studyDate } from "../apps/web/src/lib/studyDate.ts";

test("日本時間の午前0時に学習日が切り替わる", () => {
  assert.equal(studyDate(new Date("2026-12-31T14:59:59Z")), "2026-12-31");
  assert.equal(studyDate(new Date("2026-12-31T15:00:00Z")), "2027-01-01");
});

test("翌日への延期と連続日数の逆算は月末・年末・夏時間をまたげる", () => {
  for (const [day, next] of [
    ["2028-02-28", "2028-02-29"], ["2028-02-29", "2028-03-01"],
    ["2026-12-31", "2027-01-01"], ["2026-11-01", "2026-11-02"],
  ]) {
    assert.equal(shiftStudyDate(day, 1), next);
    assert.equal(shiftStudyDate(next, -1), day);
    assert.equal(daysBetween(day, next), 1);
    assert.equal(daysBetween(next, day), -1);
  }
});

test("不正な日付を別の月に繰り上げない", () => {
  for (const value of ["2027-02-29", "2026-04-31", "2027-2-01", ""]) {
    assert.equal(parseStudyDate(value), null);
    assert.equal(getPlanWindow(value), null);
    assert.equal(shiftStudyDate(value, 1), "");
  }
});

test("日本時間の今日から試験前日までを同じ日数で生成する", () => {
  const now = new Date("2028-02-27T15:30:00Z");
  assert.deepEqual(getPlanWindow("2028-03-01", now), {
    startDate: "2028-02-28", endDate: "2028-02-29", totalDays: 2,
  });
  assert.deepEqual(getPlanWindow("2028-02-28", now), {
    startDate: "2028-02-28", endDate: "2028-02-28", totalDays: 1,
  });
});

test("長期計画は日数と最終日を一緒に制限する", () => {
  const plan = getPlanWindow("2030-01-01", new Date("2027-12-31T15:00:00Z"));
  assert.deepEqual(plan, { startDate: "2028-01-01", endDate: "2028-12-31", totalDays: 366 });
});
