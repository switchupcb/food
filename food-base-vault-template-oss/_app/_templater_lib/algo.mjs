export function stepWinsorizedEma({ prevTrend, rawWeight, gapDays = 1, alpha = 0.12, maxJumpPct = 0.015 }) {
  if (!Number.isFinite(rawWeight) || rawWeight <= 0) return prevTrend;
  if (prevTrend === null || !Number.isFinite(prevTrend) || prevTrend <= 0) return rawWeight;
  const maxJump = prevTrend * maxJumpPct;
  const clamped = Math.max(prevTrend - maxJump, Math.min(prevTrend + maxJump, rawWeight));
  const effAlpha = 1 - Math.pow(1 - alpha, Math.min(Math.max(1, gapDays), 7));
  return prevTrend + effAlpha * (clamped - prevTrend);
}

export function stepKalmanTdee({
  prevTdee,
  kalmanP = 6400,
  intake,
  isPartial = false,
  isFasting = false,
  deltaTrendLb = 0,
  spanDays = 7,
  qProcess = 900,
  rMeas = 25000,
}) {
  if (isPartial || isFasting || !Number.isFinite(intake) || intake < prevTdee * 0.5) {
    return { tdee: prevTdee, kalmanP };
  }
  const observedTdee = intake - (deltaTrendLb * 3500) / Math.max(1, spanDays);
  const predP = kalmanP + qProcess;
  const K = predP / (predP + rMeas);
  const nextTdee = prevTdee + K * (observedTdee - prevTdee);
  const nextP = (1 - K) * predP;
  return { tdee: nextTdee, kalmanP: nextP };
}
