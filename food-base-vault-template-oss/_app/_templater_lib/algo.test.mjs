import test from "node:test";
import assert from "node:assert/strict";
import { stepWinsorizedEma, stepKalmanTdee } from "./algo.mjs";

test("stepWinsorizedEma clamps single-day scale spikes beyond 1.5%", () => {
  const next = stepWinsorizedEma({ prevTrend: 150, rawWeight: 165, gapDays: 1 });
  assert.ok(next < 150.3, `Expected clamped EMA nudge, got ${next}`);
});

test("stepKalmanTdee ignores partial-logging and fasting days", () => {
  const res = stepKalmanTdee({ prevTdee: 2400, kalmanP: 6400, intake: 600, isPartial: true });
  assert.equal(res.tdee, 2400);
});
