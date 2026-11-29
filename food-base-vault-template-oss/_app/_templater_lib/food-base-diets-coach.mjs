// ============================================================================
// _app/_templater_lib/food-base-diets-coach.mjs
// ============================================================================

import {
  deterministicBase36Id,
  sanitizeFilename,
  extractLinkStem,
  csvEscape,
  parseCSV,
} from "./critical.mjs";
import * as algo from "./algo.mjs";

const {
  stepWinsorizedEma,
  stepKalmanTdee,
} = algo;

function createTpShim(app) {
  const { Notice: NoticeCtor } = globalThis;
  return {
    obsidian: { Notice: NoticeCtor },
    date: { now: () => new Date().toISOString().slice(0, 10) },
    file: {
      move: async (newPath, f) => {
        if (f && app?.fileManager?.move) {
          await app.fileManager.move(f, `${newPath}.md`);
        }
      },
    },
    system: {
      suggester: async (_labels, vals) => (Array.isArray(vals) && vals.length > 0 ? vals : null),
      prompt: async (_p, defVal = "") => defVal,
    },
  };
}

export async function syncDietCoach(app) {
  const tp = createTpShim(app);
  // ============================================================================
  // Sync (4) Food Diet Coach.md — Damped Kalman TDEE, EMA Trend & Objective Coach
  // Reads:
  //   - 2 - food-base-diets-coach/_settings.md (starter defaults if absent)
  //   - 2 - food-base-diets-coach/_biometrics.csv
  //   - 2 - food-base-diets-coach/objectives/*.md
  // Updates:
  //   - 2 - food-base-diets-coach/_biometrics.csv (trend_weight_lb, expenditure_kcal)
  //   - 2 - food-base-diets-coach/objectives/*.md (pace, ETA, check-in countdown, macros)
  //   - 2 - food-base-diets/<Linked Diet>.md (target_kcal, protein, carbs, fat)
  // ============================================================================

  const FOOD_FOLDER = "1 - food-base";
  const DIET_FOLDER = "2 - food-base-diets";
  const COACH_FOLDER = "2 - food-base-diets-coach";
  const OBJ_FOLDER = `${COACH_FOLDER}/objectives`;
  const BIO_CSV_PATH = `${COACH_FOLDER}/_biometrics.csv`;
  const SETTINGS_PATH = `${COACH_FOLDER}/_settings.md`;
  const LOG_FOLDER = "_app/_logs";

  const BASE_BIO_HEADERS = [
    "date",
    "scale_weight_lb",
    "trend_weight_lb",
    "expenditure_kcal",
    "intake_kcal",
    "body_fat_pct",
    "waist_in",
    "fasting",
    "partial_logging",
    "photos",
    "notes",
  ];
  const daysBetween = (isoA, isoB) => {
    const a = new Date(`${isoA}T00:00:00Z`).getTime();
    const b = new Date(`${isoB}T00:00:00Z`).getTime();
    return Math.round((b - a) / 86400000);
  };

  const addDaysIso = (isoDate, days) => {
    const dt = new Date(`${isoDate}T00:00:00Z`);
    dt.setUTCDate(dt.getUTCDate() + Math.round(days));
    return dt.toISOString().slice(0, 10);
  };

  const DAYS_OF_WEEK = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  // ============================================================================
  // 1. Read Settings (Without Auto-Creating _settings.md)
  // ============================================================================
  const settingsFile = app.vault.getAbstractFileByPath(SETTINGS_PATH);
  const settingsFm = settingsFile ? (app.metadataCache.getFileCache(settingsFile)?.frontmatter || {}) : {};
  const activeObjStem = extractLinkStem(settingsFm.active_objective || "");
  const defaultCheckinDay = String(settingsFm.checkin_day || "Sunday").trim();
  const maxWeeklyKcalStep = Number(settingsFm.max_weekly_kcal_step) > 0 ? Number(settingsFm.max_weekly_kcal_step) : 150;
  const proteinPerLb = Number(settingsFm.protein_g_per_lb) > 0 ? Number(settingsFm.protein_g_per_lb) : 1.0;
  const minFatPerLb = Number(settingsFm.min_fat_g_per_lb) > 0 ? Number(settingsFm.min_fat_g_per_lb) : 0.3;

  // ============================================================================
  // 2. Load _biometrics.csv & Optional Daily Intake from Vault Food Logs
  // ============================================================================
  const bioFile = app.vault.getAbstractFileByPath(BIO_CSV_PATH);
  if (!bioFile) {
    new Notice("❌ No _biometrics.csv found. Run (2) Food Diet Coach - Log Biometrics or Sync (3) Macrofactor Biometrics first.");
    return;
  }

  const { headers: existingHeaders, records: rawBio } = parseCSV(await app.vault.read(bioFile));
  const allHeaders = [...new Set([...BASE_BIO_HEADERS, ...existingHeaders])];
  const rows = [...rawBio].filter((r) => r.date).sort((a, b) => a.date.localeCompare(b.date));

  // ============================================================================
  // 3. Run 4-Rule Damped EMA Trend Weight & 1D Kalman Expenditure Filter
  // ============================================================================
  let prevTrend = null;
  let prevDate = null;
  let estTdee = null;
  let kalmanP = 40000; // Initial state variance (kcal^2)
  const Q_PROCESS = 900; // Daily metabolic drift variance (~30 kcal/day std)
  const R_MEAS = 25000; // Daily energy-balance measurement noise variance
  const EMA_ALPHA = 0.12;

  const trendHistory = []; // { date, trend }

  for (const r of rows) {
    const rawW = parseFloat(r.scale_weight_lb);
    const existingTrend = parseFloat(r.trend_weight_lb);
    const existingExp = parseFloat(r.expenditure_kcal);
    const intake = parseFloat(r.intake_kcal);

    if (Number.isFinite(intake) && intake > 0) {
      r.intake_kcal = String(Math.round(intake));
    }

    // Rule 1: Winsorized EMA Trend Weight (clamp daily scale spikes beyond +-1.5%)
    if (Number.isFinite(rawW) && rawW > 0) {
      if (prevTrend === null) {
        prevTrend = Number.isFinite(existingTrend) && existingTrend > 0 ? existingTrend : rawW;
      } else {
        const gapDays = prevDate ? Math.max(1, daysBetween(prevDate, r.date)) : 1;
        const maxJump = prevTrend * 0.015;
        const clampedW = Math.max(prevTrend - maxJump, Math.min(prevTrend + maxJump, rawW));
        const effAlpha = 1 - Math.pow(1 - EMA_ALPHA, Math.min(gapDays, 7));
        prevTrend = prevTrend + effAlpha * (clampedW - prevTrend);
      }
      prevDate = r.date;
      r.trend_weight_lb = prevTrend.toFixed(2);
      trendHistory.push({ date: r.date, trend: prevTrend });
    } else if (Number.isFinite(existingTrend) && existingTrend > 0) {
      prevTrend = existingTrend;
      prevDate = r.date;
      trendHistory.push({ date: r.date, trend: prevTrend });
    }

    // Initialize TDEE from imported MacroFactor baseline or weight * 15
    if (estTdee === null) {
      if (Number.isFinite(existingExp) && existingExp > 800) {
        estTdee = existingExp;
        kalmanP = 6400;
      } else if (prevTrend !== null) {
        estTdee = prevTrend * 15;
      }
    }

    // Rule 2 & 3: Partial-Day Filter + 1D Kalman Expenditure Update over 7-day window
    const isFasting = (r.fasting || "").toLowerCase() === "yes";
    const isPartial = (r.partial_logging || "").toLowerCase() === "yes";
    const validIntake = Number.isFinite(intake) && !isFasting && !isPartial && estTdee !== null && intake >= estTdee * 0.5;

    if (estTdee !== null && prevTrend !== null && trendHistory.length >= 4 && validIntake) {
      // Look back ~7 days in trendHistory
      const anchor = trendHistory.find((h) => daysBetween(h.date, r.date) >= 5 && daysBetween(h.date, r.date) <= 10);
      if (anchor) {
        const spanDays = daysBetween(anchor.date, r.date);
        const deltaLb = prevTrend - anchor.trend;
        const avgDailyBalanceKcal = (deltaLb * 3500) / spanDays;
        const observedTdee = intake - avgDailyBalanceKcal;

        // Kalman predict + update
        kalmanP += Q_PROCESS;
        const K = kalmanP / (kalmanP + R_MEAS);
        estTdee = estTdee + K * (observedTdee - estTdee);
        kalmanP = (1 - K) * kalmanP;
      }
    }

    if (estTdee !== null) {
      r.expenditure_kcal = String(Math.round(estTdee));
    }
  }

  // Write updated trend_weight_lb, expenditure_kcal & intake_kcal back to _biometrics.csv
  const updatedCsv = [
    allHeaders.join(","),
    ...rows.map((r) => allHeaders.map((h) => csvEscape(r[h] ?? "")).join(",")),
  ].join("\n") + "\n";
  await app.vault.modify(bioFile, updatedCsv);

  // ============================================================================
  // 4. Compute Actual 14-Day Trend Pace & Latest Biometric State
  // ============================================================================
  const latestTrendEntry = trendHistory.at(-1) || null;
  const currentTrendLb = latestTrendEntry ? Number(latestTrendEntry.trend.toFixed(2)) : 0;
  const currentTdeeKcal = estTdee !== null ? Math.round(estTdee) : 2200;

  let actualPaceLbWk = 0;
  if (latestTrendEntry && trendHistory.length >= 2) {
    const pastEntry = [...trendHistory]
      .reverse()
      .find((h) => daysBetween(h.date, latestTrendEntry.date) >= 7 && daysBetween(h.date, latestTrendEntry.date) <= 21) || trendHistory.at(0);
    const span = daysBetween(pastEntry.date, latestTrendEntry.date);
    if (span > 0) {
      actualPaceLbWk = Number((((latestTrendEntry.trend - pastEntry.trend) / span) * 7).toFixed(2));
    }
  }

  // ============================================================================
  // 5. Update Active Objectives & Linked Diet Macro Targets (Weekly Check-In)
  // ============================================================================
  const todayIso = tp.date.now("YYYY-MM-DD");
  const todayDowIdx = new Date(`${todayIso}T00:00:00Z`).getUTCDay();

  let updatedObjectives = 0;
  let updatedDiets = 0;
  const summaryNotes = [];

  for (const objFile of app.vault.getMarkdownFiles().filter((x) => x.path.startsWith(`${OBJ_FOLDER}/`))) {
    const fm = app.metadataCache.getFileCache(objFile)?.frontmatter || {};
    if (fm.type !== "diet-objective") continue;
    const isActive = String(fm.status || "").toLowerCase() === "active" || (activeObjStem && objFile.basename.toLowerCase() === activeObjStem.toLowerCase());
    if (!isActive) continue;

    const targetLb = Number(fm.objective_weight_lb) || currentTrendLb;
    const ratePctWk = Number(fm.objective_rate_pct_wk) || 0;
    const checkinDayName = String(fm.checkin_day || defaultCheckinDay).trim();
    const targetDowIdx = Math.max(0, DAYS_OF_WEEK.findIndex((d) => d.toLowerCase() === checkinDayName.toLowerCase()));
    const daysUntilCheckin = (targetDowIdx - todayDowIdx + 7) % 7;

    const effTrendLb = currentTrendLb > 0 ? currentTrendLb : (Number(fm.current_trend_weight_lb) || 0);
    const targetPaceLbWk = Number((effTrendLb * (ratePctWk / 100)).toFixed(2));
    const lbsRemaining = targetLb - effTrendLb;

    // Estimate finish date (ETA) using target pace (fallback to actual pace if same sign)
    let etaDate = "";
    const effectivePace = Math.abs(targetPaceLbWk) > 0.01 ? targetPaceLbWk : actualPaceLbWk;
    if (Math.abs(lbsRemaining) <= 0.2) {
      etaDate = todayIso;
    } else if (effectivePace !== 0 && Math.sign(lbsRemaining) === Math.sign(effectivePace)) {
      const weeksLeft = Math.abs(lbsRemaining / effectivePace);
      etaDate = addDaysIso(todayIso, weeksLeft * 7);
    }

    // Rule 4: Weekly Check-In Guardrails on Target Calories & Macros
    const dailyEnergyDelta = (targetPaceLbWk * 3500) / 7;
    const rawRecommendedKcal = Math.round(currentTdeeKcal + dailyEnergyDelta);
    const prevTargetKcal = Number(fm.target_kcal) || rawRecommendedKcal;
    const lastCheckin = String(fm.last_checkin_date || "").trim();
    const isCheckinDue = daysUntilCheckin === 0 || !lastCheckin || daysBetween(lastCheckin, todayIso) >= 7;

    let newTargetKcal = prevTargetKcal;
    if (isCheckinDue) {
      const step = Math.max(-maxWeeklyKcalStep, Math.min(maxWeeklyKcalStep, rawRecommendedKcal - prevTargetKcal));
      newTargetKcal = Math.max(1200, Math.round(prevTargetKcal + step));
    }

    const proteinG = Math.round(effTrendLb * proteinPerLb);
    const minFatG = Math.round(effTrendLb * minFatPerLb);
    const fatG = Math.max(minFatG, Math.round((newTargetKcal * 0.28) / 9));
    const carbsG = Math.max(0, Math.round((newTargetKcal - proteinG * 4 - fatG * 9) / 4));

    await app.fileManager.processFrontMatter(objFile, (ofm) => {
      ofm.current_trend_weight_lb = effTrendLb;
      ofm.actual_pace_lb_wk = actualPaceLbWk;
      ofm.estimated_eta_date = etaDate;
      ofm.days_until_checkin = daysUntilCheckin;
      ofm.estimated_expenditure_kcal = currentTdeeKcal;
      ofm.target_kcal = newTargetKcal;
      ofm.target_protein_g = proteinG;
      ofm.target_carbs_g = carbsG;
      ofm.target_fat_g = fatG;
      if (isCheckinDue) ofm.last_checkin_date = todayIso;
    });
    updatedObjectives++;

    // Propagate updated targets to linked 2 - food-base-diets/<Diet>.md
    const linkedDietStem = extractLinkStem(fm.linked_diet || "");
    if (linkedDietStem) {
      const dietFile = app.vault.getMarkdownFiles().find(
        (f) => f.path.startsWith(`${DIET_FOLDER}/`) && !f.path.startsWith(`${COACH_FOLDER}/`) && f.basename.toLowerCase() === linkedDietStem.toLowerCase()
      );
      if (dietFile) {
        await app.fileManager.processFrontMatter(dietFile, (dfm) => {
          dfm.target_kcal = newTargetKcal;
          dfm.target_protein_g = proteinG;
          dfm.target_carbs_g = carbsG;
          dfm.target_fat_g = fatG;
          if (isCheckinDue) dfm.program_update_date = todayIso;
        });
        updatedDiets++;
      }
    }

    summaryNotes.push(
      `- **${objFile.basename}**: Trend \`${effTrendLb} lb\` (Actual \`${actualPaceLbWk >= 0 ? "+" : ""}${actualPaceLbWk} lb/wk\` vs Target \`${targetPaceLbWk >= 0 ? "+" : ""}${targetPaceLbWk} lb/wk\`) | Est. TDEE \`${currentTdeeKcal} kcal\` | Target \`${newTargetKcal} kcal\` (\`${proteinG}P / ${carbsG}C / ${fatG}F\`) | Check-in in \`${daysUntilCheckin}d\``
    );
  }

  // ============================================================================
  // 6. Write Coach Sync Log to _app/_logs/
  // ============================================================================
  if (!app.vault.getAbstractFileByPath("_app")) await app.vault.createFolder("_app");
  if (!app.vault.getAbstractFileByPath(LOG_FOLDER)) await app.vault.createFolder(LOG_FOLDER);

  const nowIso = tp.date.now("YYYY-MM-DDTHH:mm:ss");
  const stamp = tp.date.now("YYYY-MM-DD-HHmmss");
  const logTitle = `coach-log-${stamp}`;
  await tp.file.move(`${LOG_FOLDER}/${logTitle}`);

  const summary = `[coach] Rows: ${rows.length} | Trend: ${currentTrendLb} lb | Est. TDEE: ${currentTdeeKcal} kcal | Objectives Updated: ${updatedObjectives} | Diets Updated: ${updatedDiets}`;
  new Notice(`✅ ${summary}`);
}
