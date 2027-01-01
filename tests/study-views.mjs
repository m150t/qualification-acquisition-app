import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

const hooks = registerHooks({
  resolve(name, context, next) {
    if (name === "../reports/studyByDate") return next(name + ".ts", context);
    if (name === "@/lib/studyDate") {
      return next(new URL("../apps/web/src/lib/studyDate.ts", import.meta.url).href, context);
    }
    return next(name, context);
  },
});
const { summarizeStudy } = await import("../apps/web/src/features/dashboard/summarizeStudy.ts");
const { buildFallbackPlan, normalizePlanItems } = await import("../apps/web/src/features/goal/planItems.ts");
const { studyByDate, monthTotals } = await import("../apps/web/src/features/reports/studyByDate.ts");
hooks.deregister();

test("同じ日の最新日報だけを集計し、年をまたいで連続日数を数える", () => {
  const reports = [
    { date: "2027-01-01", savedAt: "2027-01-01T10:00Z", studyTime: 1.5, tasksCompleted: 2 },
    { date: "2026-12-31", savedAt: "2026-12-31T12:00Z", studyTime: 1, tasksCompleted: 1 },
    { date: "2027-01-01", savedAt: "2027-01-01T08:00Z", studyTime: 3, tasksCompleted: 4 },
  ];
  const summary = summarizeStudy(reports, "2027-01-01", [], 2);
  assert.equal(summary.latestReport, reports[0]);
  assert.equal(summary.streakDays, 2);
  assert.equal(summary.totalTasksCompleted, 3);
  assert.equal(summary.totalStudyHoursText, "2.5");
  assert.equal(summary.totalProgress, 100);
  assert.equal(summary.shouldShowPlanReview, false);
});

test("日報がない場合、最初の予定から3日で見直しを促す", () => {
  const summary = days => summarizeStudy([], "2027-01-04", days, days.length);
  assert.equal(summary([]).totalProgress, 0);
  assert.equal(summary([]).latestReport, null);
  assert.equal(summary(["2027-01-02"]).shouldShowPlanReview, false);
  assert.equal(summary(["2027-01-02", "2027-01-01"]).shouldShowPlanReview, true);
});

test("計画の旧形式と新形式を読み、日本時間で標準計画を作成する", t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2028-02-27T15:00Z") });
  const items = normalizePlanItems([{ topics: ["復習"] }, { tasks: ["模試"], topics: ["旧"] }]);
  assert.deepEqual(items.map(day => day.topics), [["復習"], ["模試"]]);
  assert.deepEqual(buildFallbackPlan("2028-03-01").map(day => day.date), ["2028-02-28", "2028-02-29"]);
  assert.deepEqual(buildFallbackPlan("invalid"), []);
});

test("同日に1時間から2時間へ更新した場合、両画面で2時間になる", () => {
  const date = "2027-01-01";
  const reports = [1, 2].map((studyTime, i) => ({
    date, studyTime, savedAt: date + "T0" + i + ":00Z", tasksCompleted: i,
  }));
  for (const rows of [reports, [...reports].reverse()]) {
    const summary = summarizeStudy(rows, date, [], 3);
    assert.equal(summary.totalStudyHoursText, "2");
    assert.equal(summary.totalTasksCompleted, 1);
    assert.equal(summary.latestReport.studyTime, 2);
    assert.equal(summary.streakDays, 1);
    const { days } = studyByDate(rows);
    assert.equal(days.get(date).hours, 2);
    assert.deepEqual(monthTotals(days, "2027-01"), { daysCompleted: 1, totalHours: 2 });
  }
});

test("月初の記録は前月に含めず、無効な時間や日付を除く", () => {
  const { days } = studyByDate([
    { date: "2028-02-29", studyTime: 0.5 },
    { date: "2028-02-30", studyTime: 4 },
    { date: "2028-03-01", studyTime: 2 },
    { date: "2028-03-02", studyTime: -1 },
    { date: "2028-03-03", studyTime: null },
  ]);
  assert.deepEqual(monthTotals(days, "2028-02"), { daysCompleted: 1, totalHours: 0.5 });
  assert.deepEqual(monthTotals(days, "2028-03"), { daysCompleted: 1, totalHours: 2 });
});

test("0時間に訂正した日は学習日数と連続記録から除く", () => {
  const date = "2027-01-01";
  const rows = [2, 0].map((studyTime, i) => ({ date, studyTime, savedAt: date + "T0" + i + ":00Z" }));
  const summary = summarizeStudy(rows, date, [], 0);
  assert.equal(summary.streakDays, 0);
  assert.equal(summary.totalStudyHoursText, "0");
  assert.deepEqual(monthTotals(studyByDate(rows).days, "2027-01"), { daysCompleted: 0, totalHours: 0 });
});
