// ============================================================================
// _app/_templater_lib/macrofactor.mjs
// Consolidated MacroFactor CSV Importers (Food Log, Brands, Diets, Biometrics)
// ============================================================================

import {
  deterministicBase36Id,
  sanitizeFilename,
  extractLinkStem,
  csvEscape,
  parseCSV,
} from "./critical.mjs";
import { stepWinsorizedEma, stepKalmanTdee } from "./algo.mjs";

function createShimContext(app, csvText, sourceFileName) {
  let wrappedApp = app;
  if (typeof csvText === "string" && csvText.trim()) {
    const virtualName = sourceFileName || "MacroFactor-Import.csv";
    const origGetFiles = app.vault.getFiles.bind(app.vault);
    const origRead = app.vault.read.bind(app.vault);
    const origCachedRead = (app.vault.cachedRead || app.vault.read).bind(app.vault);
    const virtualFile = {
      path: virtualName,
      name: virtualName,
      basename: virtualName.replace(/\.csv$/i, ""),
      extension: "csv",
      stat: { mtime: Date.now() },
    };
    wrappedApp = Object.create(app, {
      vault: {
        value: Object.create(app.vault, {
          getFiles: { value: () => [virtualFile, ...origGetFiles()] },
          read: { value: async (f) => ((f?.path === virtualName || f === virtualName) ? csvText : origRead(f)) },
          cachedRead: { value: async (f) => ((f?.path === virtualName || f === virtualName) ? csvText : origCachedRead(f)) },
        }),
      },
    });
  }

  const { Notice: NoticeCtor } = globalThis;
  const tp = {
    obsidian: { Notice: NoticeCtor },
    date: { now: () => new Date().toISOString().slice(0, 10) },
    file: {
      move: async (newPath, f) => {
        if (f && wrappedApp?.fileManager?.move) {
          await wrappedApp.fileManager.move(f, `${newPath}.md`);
        }
      },
    },
    system: {
      suggester: async (_labels, vals) => (Array.isArray(vals) && vals.length > 0 ? vals[0] : null),
      prompt: async (_p, defVal = "") => defVal,
    },
  };

  const pickNativeCsvFile = () => {
    if (typeof csvText === "string" && csvText.trim()) {
      const name = sourceFileName || "import.csv";
      return Promise.resolve({
        name,
        fileName: name,
        rawText: csvText,
        content: csvText,
        text: async () => csvText,
      });
    }
    return Promise.resolve(null);
  };

  const pickMultipleNativeCsvFiles = async () => {
    const single = await pickNativeCsvFile();
    return single ? [single] : [];
  };
  return { app: wrappedApp, tp, pickNativeCsvFile, pickMultipleNativeCsvFiles };
}

export async function syncFoodLog(rawApp, csvText, sourceFileName = "") {
  const { app, tp, pickNativeCsvFile, pickMultipleNativeCsvFiles } = createShimContext(rawApp, csvText, sourceFileName);
    // ============================================================================
  // Sync Macrofactor Log.md — Native Obsidian JS Sync Engine (Desktop + Mobile)
  // SCHEMA_VERSION = 3 (56 Nutrients, Alias-Aware Brand Matching, Algorithmic Alternatives)
  // ============================================================================
  const OUTPUT_FOLDER = "1 - food-base";
  const SCHEMA_VERSION = 3;

  const NUTRIENT_MAP = {
    "Calories (kcal)": "calories_kcal",
    "Fat (g)": "fat_g",
    "Carbs (g)": "carbs_g",
    "Protein (g)": "protein_g",
    "Saturated Fat (g)": "saturated_fat_g",
    "Trans Fat (g)": "trans_fat_g",
    "Monounsaturated Fat (g)": "monounsaturated_fat_g",
    "Polyunsaturated Fat (g)": "polyunsaturated_fat_g",
    "Cholesterol (mg)": "cholesterol_mg",
    "Sodium (mg)": "sodium_mg",
    "Fiber (g)": "fiber_g",
    "Sugars (g)": "sugars_g",
    "Sugars Added (g)": "added_sugars_g",
    "Sugar Alcohols (g)": "sugar_alcohols_g",
    "Starch (g)": "starch_g",
    "Vitamin A (mcg)": "vitamin_a_mcg",
    "Vitamin C (mg)": "vitamin_c_mg",
    "Vitamin D (mcg)": "vitamin_d_mcg",
    "Vitamin E (mg)": "vitamin_e_mg",
    "Vitamin K (mcg)": "vitamin_k_mcg",
    "B1, Thiamine (mg)": "b1_thiamine_mg",
    "B2, Riboflavin (mg)": "b2_riboflavin_mg",
    "B3, Niacin (mg)": "b3_niacin_mg",
    "B5, Pantothenic Acid (mg)": "b5_pantothenic_acid_mg",
    "B6, Pyridoxine (mg)": "b6_pyridoxine_mg",
    "B9, Folate (mcg)": "b9_folate_mcg",
    "Folate (mcg)": "b9_folate_mcg",
    "B12, Cobalamin (mcg)": "b12_cobalamin_mcg",
    "Choline (mg)": "choline_mg",
    "Calcium (mg)": "calcium_mg",
    "Iron (mg)": "iron_mg",
    "Magnesium (mg)": "magnesium_mg",
    "Phosphorus (mg)": "phosphorus_mg",
    "Potassium (mg)": "potassium_mg",
    "Zinc (mg)": "zinc_mg",
    "Copper (mg)": "copper_mg",
    "Manganese (mg)": "manganese_mg",
    "Selenium (mcg)": "selenium_mcg",
    "Omega-3 (g)": "omega_3_g",
    "Omega-3 ALA (g)": "omega_3_ala_g",
    "Omega-3 DHA (g)": "omega_3_dha_g",
    "Omega-3 EPA (g)": "omega_3_epa_g",
    "Omega-6 (g)": "omega_6_g",
    "Cysteine (g)": "cysteine_g",
    "Histidine (g)": "histidine_g",
    "Isoleucine (g)": "isoleucine_g",
    "Leucine (g)": "leucine_g",
    "Lysine (g)": "lysine_g",
    "Methionine (g)": "methionine_g",
    "Phenylalanine (g)": "phenylalanine_g",
    "Threonine (g)": "threonine_g",
    "Tryptophan (g)": "tryptophan_g",
    "Tyrosine (g)": "tyrosine_g",
    "Valine (g)": "valine_g",
    "Alcohol (g)": "alcohol_g",
    "Caffeine (mg)": "caffeine_mg",
    "Water (g)": "water_g",
  };

  const ROUND_DECIMALS = {
    calories_kcal: 2,
    fat_g: 2,
    carbs_g: 2,
    protein_g: 2,
    fiber_g: 2,
    sugars_g: 2,
    added_sugars_g: 2,
    sodium_mg: 2,
    potassium_mg: 2,
    calcium_mg: 2,
    iron_mg: 2,
    cholesterol_mg: 2,
  };

  const IGNORED_FOOD_PATTERNS = [
    /^quick\s*-?\s*add(\s+calories)?$/i,
    /^custom\s+calories$/i,
  ];



  // 1. Locate MacroFactor CSV (Vault auto-detect + Native OS File Picker)
  const vaultCsvFiles = app.vault.getFiles()
    .filter((f) => f.extension.toLowerCase() === "csv" && f.name.toLowerCase().includes("macrofactor"))
    .sort((a, b) => b.stat.mtime - a.stat.mtime);

  let csvRaw = "";
  let csvLabel = "";

  if (vaultCsvFiles.length > 0) {
    const options = [
      ...vaultCsvFiles.map((f) => `📄 Vault: ${f.path} (${new Date(f.stat.mtime).toLocaleDateString()})`),
      "📂 Browse Device (Downloads / Files app)...",
    ];
    const values = [...vaultCsvFiles, "BROWSE_NATIVE"];

    const choice = await tp.system.suggester(options, values, false, "Select MacroFactor Food Log CSV to sync");
    if (!choice) return;

    if (choice === "BROWSE_NATIVE") {
      const picked = await pickNativeCsvFile();
      if (!picked) {
        new Notice("Sync cancelled.");
        return;
      }
      csvRaw = await picked.text();
      csvLabel = picked.name;
    } else {
      csvRaw = await app.vault.read(choice);
      csvLabel = choice.name;
    }
  } else {
    new Notice("📂 Select your MacroFactor Food Log CSV export...");
    const picked = await pickNativeCsvFile();
    if (!picked) {
      new Notice("Sync cancelled (no CSV selected).");
      return;
    }
    csvRaw = await picked.text();
    csvLabel = picked.name;
  }

  new Notice(`⏳ Syncing ${csvLabel}...`);

  // 2. RFC-4180 Compliant CSV Parser
  // 3. Normalization & Matching Helpers
  function stripVariantSuffix(name) {
    return name.replace(/__v_\d+$/i, "").trim();
  }

  function extractBrand(name) {
    const noVer = stripVariantSuffix(name);
    const m = noVer.match(/\s+by\s+(.+)$/i);
    return m ? m[1].trim() : "";
  }

  function canonicalKey(name) {
    const noVer = stripVariantSuffix(name);
    return sanitizeFilename(noVer).toLowerCase();
  }

  function parseFloatSafe(val) {
    if (val === null || val === undefined || val === "") return null;
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  }

  function isValidWeight(weightG, unit) {
    if (weightG === null || weightG <= 0) return false;
    const u = unit.toLowerCase();
    if (weightG < 1.0 && !["g", "gram", "grams", "mg", "mcg"].includes(u)) {
      return false;
    }
    return true;
  }

  function roundNutrient(key, val) {
    const dec = ROUND_DECIMALS[key] ?? 4;
    const factor = Math.pow(10, dec);
    return Math.round(val * factor) / factor;
  }

  function nutrientsMatch(a, b, keys, relTol, absTol) {
    for (const k of keys) {
      const va = Number(a[k] ?? 0);
      const vb = Number(b[k] ?? 0);
      const diff = Math.abs(va - vb);
      const allowed = Math.max(absTol, relTol * Math.max(Math.abs(va), Math.abs(vb)));
      if (diff > allowed) return false;
    }
    return true;
  }

  function buildDiffReason(existing, incoming, keys) {
    const diffs = [];
    for (const k of keys) {
      const va = Number(existing[k] ?? 0);
      const vb = Number(incoming[k] ?? 0);
      const diff = Math.abs(va - vb);
      if (diff > Math.max(0.05, 0.02 * Math.max(Math.abs(va), Math.abs(vb)))) {
        diffs.push(`${k}: ${va} -> ${vb}`);
      }
    }
    return diffs.slice(0, 6).join(", ") || "Macro variation";
  }

  function extractWikiTarget(raw) {
    if (!raw) return "";
    const s = String(raw).trim();
    const m = s.match(/^\[\[([^\]|#]+)/);
    return m ? m[1].trim() : s;
  }

  // 4. Parse CSV & Group by (canonical_key, serving_size)
  const { headers, records } = parseCSV(csvRaw);
  const csvNutrientKeys = [...new Set(
    Object.entries(NUTRIENT_MAP)
      .filter(([csvCol]) => headers.includes(csvCol))
      .map(([, yamlKey]) => yamlKey)
  )];

  if (!app.vault.getAbstractFileByPath(OUTPUT_FOLDER)) {
    await app.vault.createFolder(OUTPUT_FOLDER);
  }

  const groupedRows = new Map();
  for (const row of records) {
    const rawName = (row["Food Name"] || "").trim();
    if (!rawName) continue;
    if (IGNORED_FOOD_PATTERNS.some((rx) => rx.test(rawName))) continue;

    const qty = parseFloatSafe(row["Serving Qty"]);
    if (!qty || qty <= 0) continue;

    const unit = (row["Serving Size"] || "serving").trim();
    const cKey = canonicalKey(rawName);
    const groupId = `${cKey}|||${unit.toLowerCase()}`;

    const rawWeight = parseFloatSafe(row["Serving Weight (g)"]);
    const normWeight = isValidWeight(rawWeight, unit) ? roundNutrient("serving_weight_g", rawWeight / qty) : null;

    const normalized = {};
    for (const [csvCol, yamlKey] of Object.entries(NUTRIENT_MAP)) {
      if (!headers.includes(csvCol)) continue;
      const rawNum = parseFloatSafe(row[csvCol]);
      normalized[yamlKey] = rawNum !== null ? roundNutrient(yamlKey, rawNum / qty) : 0;
    }

    const entry = {
      rawName: stripVariantSuffix(rawName),
      cKey,
      unit,
      normWeight,
      exactUnitSource: Math.abs(qty - 1.0) < 1e-6,
      date: row["Date"] || "",
      nutrients: normalized,
    };

    if (!groupedRows.has(groupId)) groupedRows.set(groupId, []);
    groupedRows.get(groupId).push(entry);
  }

  const targetVariants = [];
  for (const rows of groupedRows.values()) {
    rows.sort((a, b) => (b.exactUnitSource ? 1 : 0) - (a.exactUnitSource ? 1 : 0));
    const variants = [];

    for (const r of rows) {
      const relTol = r.exactUnitSource ? 0.02 : 0.06;
      const absTol = r.exactUnitSource ? 0.05 : 0.85;
      const match = variants.find((v) =>
        nutrientsMatch(v.nutrients, r.nutrients, csvNutrientKeys, relTol, absTol)
      );

      if (match) {
        if (r.rawName !== match.food_name && !match.aliases.includes(r.rawName)) {
          match.aliases.push(r.rawName);
        }
        if (r.exactUnitSource && !match.exactUnitSource) {
          match.nutrients = r.nutrients;
          match.exactUnitSource = true;
          if (r.normWeight !== null) match.normWeight = r.normWeight;
        }
      } else {
        variants.push({
          cKey: r.cKey,
          food_name: r.rawName,
          unit: r.unit,
          normWeight: r.normWeight,
          exactUnitSource: r.exactUnitSource,
          nutrients: r.nutrients,
          aliases: [],
        });
      }
    }

    variants.forEach((v, idx) => {
      v.variantIndex = idx + 1;
      v.isLatest = idx === variants.length - 1;
      targetVariants.push(v);
    });
  }

  // 5. Index Existing Markdown Notes in food-base/ (By Stem AND Alias+Unit)
  const existingFiles = app.vault.getMarkdownFiles().filter((f) => f.path.startsWith(`${OUTPUT_FOLDER}/`));
  const existingByStem = new Map();
  const existingByAliasAndUnit = new Map();

  for (const f of existingFiles) {
    const cache = app.metadataCache.getFileCache(f);
    const fm = { ...(cache?.frontmatter || {}) };
    const record = { file: f, fm };
    existingByStem.set(f.basename, record);

    const unitKey = String(fm.serving_size || "serving").trim().toLowerCase();
    const namesToIndex = [
      fm.food_name,
      f.basename,
      ...(Array.isArray(fm.aliases) ? fm.aliases : []),
    ].filter(Boolean);

    for (const n of namesToIndex) {
      const lookup = `${canonicalKey(String(n))}|||${unitKey}`;
      if (!existingByAliasAndUnit.has(lookup)) {
        existingByAliasAndUnit.set(lookup, record);
      }
    }
  }

  let stats = { synced: 0, added: 0, unlogged: 0, errors: 0 };
  const debugLog = {
    added: [],
    needsReview: [],
    unlogged: [],
  };

  const matchedStems = new Set();
  const nowIso = new Date().toISOString().slice(0, 19);

  // 5B. Execute User Declarative Controls (duplicate_of, set_as_unique, set_as_only_version)
  let controlsExecuted = false;

  for (const [stem, item] of existingByStem.entries()) {
    const fm = item.fm;
    if (String(fm.source || "").toLowerCase() === "manual") continue;

    // 1) duplicate_of: Merge food_name & aliases into target note, then delete duplicate
    if (fm.duplicate_of) {
      const targetStem = extractWikiTarget(fm.duplicate_of);
      const targetItem = existingByStem.get(targetStem);
      if (targetItem && targetStem !== stem) {
        await app.fileManager.processFrontMatter(targetItem.file, (tfm) => {
          const aliases = Array.isArray(tfm.aliases) ? [...tfm.aliases] : [];
          const toMerge = [fm.food_name, ...(Array.isArray(fm.aliases) ? fm.aliases : [])].filter(Boolean);
          for (const name of toMerge) {
            if (name !== tfm.food_name && !aliases.includes(name)) aliases.push(name);
          }
          if (aliases.length > 0) tfm.aliases = aliases;
        });
        await app.vault.trash(item.file, true);
        controlsExecuted = true;
        continue;
      }
    }

    // 2) set_as_unique: Fork variant into standalone food, keep raw CSV food_name in aliases
    if (fm.set_as_unique && String(fm.set_as_unique).trim() !== "") {
      const uniqueName = sanitizeFilename(String(fm.set_as_unique).trim());
      const unit = String(fm.serving_size || "serving").trim();
      const unitSuffix = unit.toLowerCase() === "serving" ? "" : ` (${sanitizeFilename(unit)})`;
      const newStem = `${uniqueName}${unitSuffix}`;
      const newPath = `${OUTPUT_FOLDER}/${newStem}.md`;

      if (newStem !== stem && !app.vault.getAbstractFileByPath(newPath)) {
        const oldCsvName = fm.food_name;
        await app.fileManager.processFrontMatter(item.file, (ufm) => {
          ufm.title = newStem;
          ufm.food_name = uniqueName;
          ufm.version_status = "latest";
          ufm.needs_review = false;
          delete ufm.review_reason;
          delete ufm.previous_version;
          delete ufm.set_as_unique;
          const aliases = Array.isArray(ufm.aliases) ? [...ufm.aliases] : [];
          if (oldCsvName && !aliases.includes(oldCsvName)) aliases.push(oldCsvName);
          if (aliases.length > 0) ufm.aliases = aliases;
        });
        await app.fileManager.renameFile(item.file, newPath);
        controlsExecuted = true;
        continue;
      }
    }

    // 3) set_as_only_version: Collapse all other versions of this (food, unit), promote to clean base stem
    if (fm.set_as_only_version === true) {
      const unit = String(fm.serving_size || "serving").trim();
      const unitSuffix = unit.toLowerCase() === "serving" ? "" : ` (${sanitizeFilename(unit)})`;
      const baseFoodClean = sanitizeFilename(String(fm.food_name || stem).replace(/__v_\d+$/i, ""));
      const cleanStem = `${baseFoodClean}${unitSuffix}`;
      const cKey = canonicalKey(baseFoodClean);

      // Trash all sibling variants in the same (canonical_key, unit) group
      for (const [otherStem, otherItem] of existingByStem.entries()) {
        if (otherStem === stem) continue;
        const otherUnit = String(otherItem.fm.serving_size || "serving").trim().toLowerCase();
        const otherKey = canonicalKey(String(otherItem.fm.food_name || otherStem));
        if (otherKey === cKey && otherUnit === unit.toLowerCase()) {
          await app.vault.trash(otherItem.file, true);
        }
      }

      await app.fileManager.processFrontMatter(item.file, (ofm) => {
        ofm.title = cleanStem;
        ofm.version_status = "latest";
        ofm.set_as_final_version = true;
        ofm.set_as_only_version = true;
        ofm.needs_review = false;
        delete ofm.review_reason;
        delete ofm.previous_version;
      });

      const cleanPath = `${OUTPUT_FOLDER}/${cleanStem}.md`;
      if (stem !== cleanStem && !app.vault.getAbstractFileByPath(cleanPath)) {
        await app.fileManager.renameFile(item.file, cleanPath);
      }
      controlsExecuted = true;
    }
  }

  // Re-index if any files were trashed or renamed by declarative controls
  if (controlsExecuted) {
    existingByStem.clear();
    existingByAliasAndUnit.clear();
    const updatedList = app.vault.getMarkdownFiles().filter((f) => f.path.startsWith(`${OUTPUT_FOLDER}/`));
    for (const f of updatedList) {
      const cache = app.metadataCache.getFileCache(f);
      const fm = { ...(cache?.frontmatter || {}) };
      const record = { file: f, fm };
      existingByStem.set(f.basename, record);

      const unitKey = String(fm.serving_size || "serving").trim().toLowerCase();
      const namesToIndex = [
        fm.food_name,
        f.basename,
        ...(Array.isArray(fm.aliases) ? fm.aliases : []),
      ].filter(Boolean);

      for (const n of namesToIndex) {
        const lookup = `${canonicalKey(String(n))}|||${unitKey}`;
        if (!existingByAliasAndUnit.has(lookup)) {
          existingByAliasAndUnit.set(lookup, record);
        }
      }
    }
  }

  // 6. Upsert Variants Idempotently
  for (const v of targetVariants) {
    const baseClean = sanitizeFilename(v.food_name);
    const unitSuffix = v.unit.toLowerCase() === "serving" ? "" : ` (${sanitizeFilename(v.unit)})`;
    const verSuffix = v.variantIndex > 1 ? `__v_${v.variantIndex}` : "";
    const defaultStem = `${baseClean}${unitSuffix}${verSuffix}`;

    const aliasLookup = `${v.cKey}|||${v.unit.toLowerCase()}`;
    const existing = existingByStem.get(defaultStem) || (v.variantIndex === 1 ? existingByAliasAndUnit.get(aliasLookup) : null);
    const activeStem = existing ? existing.file.basename : defaultStem;
    const filePath = `${OUTPUT_FOLDER}/${activeStem}.md`;

    matchedStems.add(activeStem);
    const detectedBrand = extractBrand(v.food_name);

    if (!existing) {
  	const createdFile = await app.vault.create(filePath, "---\n---\n");
  	const resolvedFoodId = await deterministicBase36Id("food", createdFile.basename);

  	await app.fileManager.processFrontMatter(createdFile, (fm) => {
  	  fm.type = "food";
  	  fm.food_id = resolvedFoodId;
  	  fm.title = createdFile.basename;
        fm.schema_version = SCHEMA_VERSION;
        fm.source = "macrofactor";
        fm.food_name = v.food_name;
        if (detectedBrand) fm.brand = detectedBrand;
        fm.serving_size = v.unit;
        fm.serving_qty = 1;
        if (v.normWeight !== null) fm.serving_weight_g = v.normWeight;
        fm.exact_unit_source = v.exactUnitSource;
        fm.version_status = v.isLatest ? "latest" : "previous";
        fm.discovered = nowIso;
        fm.ban_status = "unreviewed";
        fm.needs_review = v.variantIndex > 1;

        if (v.variantIndex > 1) {
          const prevStem = `${baseClean}${unitSuffix}${v.variantIndex > 2 ? `__v_${v.variantIndex - 1}` : ""}`;
          fm.previous_version = `[[${prevStem}]]`;
          const prevItem = existingByStem.get(prevStem);
          if (prevItem) {
            fm.review_reason = buildDiffReason(prevItem.fm, v.nutrients, csvNutrientKeys);
          }
        }
        if (v.aliases.length > 0) {
          fm.aliases = [...v.aliases];
        }
        for (const [k, val] of Object.entries(v.nutrients)) {
          fm[k] = val;
        }
      });
      stats.added++;
      debugLog.added.push(activeStem);
      if (v.variantIndex > 1) debugLog.needsReview.push(activeStem);
    } else {
      const isManual = String(existing.fm.source || "").toLowerCase() === "manual";
      const resolvedFoodId = existing.fm?.food_id || (await deterministicBase36Id("food", existing.file.basename));

  	await app.fileManager.processFrontMatter(existing.file, (fm) => {
  	  fm.food_id = resolvedFoodId;

        fm.schema_version = SCHEMA_VERSION;
        if (!fm.ban_status) fm.ban_status = "unreviewed";
        if (detectedBrand && !fm.brand) fm.brand = detectedBrand;
        if (isManual) return;

        fm.source = "macrofactor";
        fm.food_name = v.food_name;
        fm.serving_size = v.unit;
        fm.serving_qty = 1;
        if (v.normWeight !== null) fm.serving_weight_g = v.normWeight;
        fm.exact_unit_source = v.exactUnitSource;

        if (!fm.set_as_final_version) {
          fm.version_status = v.isLatest ? "latest" : "previous";
        }
        if (fm.reviewed === true) {
          fm.needs_review = false;
        }

        const curAliases = Array.isArray(fm.aliases) ? [...fm.aliases] : [];
        for (const a of v.aliases) {
          if (!curAliases.includes(a)) curAliases.push(a);
        }
        if (curAliases.length > 0) fm.aliases = curAliases;

        if (!fm.set_as_final_version) {
          for (const [k, val] of Object.entries(v.nutrients)) {
            fm[k] = val;
          }
        }
      });
      stats.synced++;
    }
  }

  // Mark unlogged macrofactor notes not present in this CSV
  for (const [stem, item] of existingByStem.entries()) {
    if (matchedStems.has(stem)) continue;
    if (String(item.fm.source || "").toLowerCase() !== "macrofactor") continue;
    if (item.fm.version_status !== "unlogged") {
      await app.fileManager.processFrontMatter(item.file, (fm) => {
        fm.version_status = "unlogged";
      });
      stats.unlogged++;
      debugLog.unlogged.push(stem);
    }
  }

  // 7A. Recursive 4-State Ingredient Ban Propagation (unreviewed | allowed | banned | override)
  const refreshedFiles = app.vault.getMarkdownFiles().filter((f) => f.path.startsWith(`${OUTPUT_FOLDER}/`));
  const graph = new Map();
  for (const f of refreshedFiles) {
    const cache = app.metadataCache.getFileCache(f);
    const fm = cache?.frontmatter || {};
    const ings = Array.isArray(fm.ingredients)
      ? fm.ingredients.map(extractWikiTarget).filter(Boolean)
      : [];
    graph.set(f.basename, {
      file: f,
      ban_status: String(fm.ban_status || "unreviewed").trim().toLowerCase(),
      ban_reason: fm.ban_reason ? String(fm.ban_reason).trim() : "",
      ban_status_prev: fm.ban_status_prev ? String(fm.ban_status_prev).trim().toLowerCase() : null,
      ingredients: ings,
    });
  }

  function findBannedAncestor(stem, visited = new Set()) {
    if (visited.has(stem)) return null;
    visited.add(stem);
    const node = graph.get(stem);
    if (!node) return null;

    for (const ingStem of node.ingredients) {
      const ingNode = graph.get(ingStem);
      if (!ingNode) continue;
      if (ingNode.ban_status === "banned") return ingStem;
      const deeper = findBannedAncestor(ingStem, visited);
      if (deeper) return deeper;
    }
    return null;
  }

  for (const [stem, node] of graph.entries()) {
    const isAutoReason = node.ban_reason.startsWith("Contains [[") || node.ban_reason.startsWith("Overrides [[");
    const bannedIng = findBannedAncestor(stem, new Set());

    if (bannedIng) {
      if (node.ban_status === "override" || (node.ban_status === "allowed" && isAutoReason)) {
        const expected = `Overrides [[${bannedIng}]]`;
        if (node.ban_status !== "override" || node.ban_reason !== expected) {
          await app.fileManager.processFrontMatter(node.file, (fm) => {
            fm.ban_status = "override";
            fm.ban_reason = expected;
          });
        }
        continue;
      }

      const expected = `Contains [[${bannedIng}]]`;
      const needReason = (!node.ban_reason || isAutoReason) && node.ban_reason !== expected;
      if (node.ban_status !== "banned" || needReason || !node.ban_status_prev) {
        await app.fileManager.processFrontMatter(node.file, (fm) => {
          if (!fm.ban_status_prev) fm.ban_status_prev = node.ban_status;
          fm.ban_status = "banned";
          if (needReason) fm.ban_reason = expected;
        });
      }
    } else {
      if (node.ban_status === "override") {
        await app.fileManager.processFrontMatter(node.file, (fm) => {
          fm.ban_status = "allowed";
          delete fm.ban_status_prev;
          if (isAutoReason) delete fm.ban_reason;
        });
      } else if (node.ban_status === "banned" && (isAutoReason || node.ban_status_prev)) {
        const restored = ["allowed", "banned", "unreviewed"].includes(node.ban_status_prev)
          ? node.ban_status_prev
          : "unreviewed";
        await app.fileManager.processFrontMatter(node.file, (fm) => {
          fm.ban_status = restored;
          delete fm.ban_status_prev;
          if (isAutoReason) delete fm.ban_reason;
        });
      }
    }
  }

  // 7B. Algorithmic Alternatives (100% Ordered Ingredients + Matching Unit & Macros)
  const MACRO_COMPARE_KEYS = [
    "calories_kcal",
    "protein_g",
    "carbs_g",
    "fat_g",
    "fiber_g",
    "sodium_mg",
  ];

  const altCandidates = [];
  for (const f of refreshedFiles) {
    const cache = app.metadataCache.getFileCache(f);
    const fm = cache?.frontmatter || {};
    const rawIngs = Array.isArray(fm.ingredients)
      ? fm.ingredients.map((i) => extractWikiTarget(i).toLowerCase()).filter(Boolean)
      : [];

    altCandidates.push({
      file: f,
      stem: f.basename,
      unit: String(fm.serving_size || "serving").trim().toLowerCase(),
      ingredients: rawIngs,
      ingSignature: rawIngs.join(" -> "),
      nutrients: fm,
      existingAlts: Array.isArray(fm.algorithmic_alternatives) ? fm.algorithmic_alternatives : [],
    });
  }

  for (const item of altCandidates) {
    let matchedLinks = [];

    if (item.ingredients.length > 0) {
      matchedLinks = altCandidates
        .filter((other) => {
          if (other.stem === item.stem) return false;
          if (other.ingredients.length === 0) return false;
          if (other.unit !== item.unit) return false;
          if (other.ingSignature !== item.ingSignature) return false;
          return nutrientsMatch(item.nutrients, other.nutrients, MACRO_COMPARE_KEYS, 0.02, 0.05);
        })
        .map((other) => `[[${other.stem}]]`)
        .sort();
    }

    const prevSorted = [...item.existingAlts].map(String).sort();
    const changed =
      matchedLinks.length !== prevSorted.length ||
      matchedLinks.some((val, idx) => val !== prevSorted[idx]);

    if (changed) {
      await app.fileManager.processFrontMatter(item.file, (fm) => {
        if (matchedLinks.length > 0) {
          fm.algorithmic_alternatives = matchedLinks;
        } else {
          delete fm.algorithmic_alternatives;
        }
      });
    }
  }

  // 8. Move & format the created note into _app/_logs/log-<timestamp>.md
  const LOG_FOLDER = "_app/_logs";
  if (!app.vault.getAbstractFileByPath("_app")) {
    await app.vault.createFolder("_app");
  }
  if (!app.vault.getAbstractFileByPath(LOG_FOLDER)) {
    await app.vault.createFolder(LOG_FOLDER);
  }

  const logStamp = tp.date.now("YYYY-MM-DD-HHmmss");
  const logTitle = `log-${logStamp}`;
  await tp.file.move(`${LOG_FOLDER}/${logTitle}`);

  const summaryLine = `[${OUTPUT_FOLDER}] Synced: ${stats.synced} | Added: ${stats.added} | Unlogged: ${stats.unlogged} | Errors: ${stats.errors}`;
  new Notice(`✅ ${summaryLine}`);
}

export async function syncFoodBrands(rawApp, csvText, sourceFileName = "") {
  const { app, tp, pickNativeCsvFile, pickMultipleNativeCsvFiles } = createShimContext(rawApp, csvText, sourceFileName);
    // ============================================================================
  // Sync Macrofactor Brands.md — Enrich & Rename food-base/ notes from History CSV
  // Extracts "<Base Food Name> By <Brand>", populates brand + aliases, and renames file
  // ============================================================================

  const FOOD_FOLDER = "1 - food-base";



  function normalizeKey(str) {
    return sanitizeFilename(String(str || "").replace(/__v_\d+\$/i, "")).toLowerCase();
  }

  // 1. Locate MacroFactor History CSV
  const vaultCsvFiles = app.vault.getFiles()
    .filter((f) => f.extension.toLowerCase() === "csv" && f.name.toLowerCase().includes("macrofactor"))
    .sort((a, b) => b.stat.mtime - a.stat.mtime);

  let csvRaw = "";
  let csvLabel = "";

  if (vaultCsvFiles.length > 0) {
    const options = [
      ...vaultCsvFiles.map((f) => `📄 Vault: ${f.path} (${new Date(f.stat.mtime).toLocaleDateString()})`),
      "📂 Browse Device (Downloads / Files app)...",
    ];
    const values = [...vaultCsvFiles, "BROWSE_NATIVE"];
    const choice = await tp.system.suggester(options, values, false, "Select MacroFactor History CSV to extract brands");
    if (!choice) return;

    if (choice === "BROWSE_NATIVE") {
      const picked = await pickNativeCsvFile();
      if (!picked) { new Notice("Brand sync cancelled."); return; }
      csvRaw = await picked.text();
      csvLabel = picked.name;
    } else {
      csvRaw = await app.vault.read(choice);
      csvLabel = choice.name;
    }
  } else {
    new Notice("📂 Select your MacroFactor History CSV export...");
    const picked = await pickNativeCsvFile();
    if (!picked) { new Notice("Brand sync cancelled (no CSV selected)."); return; }
    csvRaw = await picked.text();
    csvLabel = picked.name;
  }

  const { headers, records } = parseCSV(csvRaw);
  if (!headers.includes("Food Name")) {
    new Notice("❌ Invalid CSV: Expected a 'Food Name' column from MacroFactor History export.");
    return;
  }

  // 2. Build Base-Name -> Brand Map from "<Base Food Name> By <Brand>"
  const brandCandidates = new Map();
  for (const row of records) {
    const fullName = (row["Food Name"] || "").trim();
    if (!fullName) continue;

    const match = fullName.match(/^(.+?)\s+by\s+(.+)$/i);
    if (!match) continue;

    const baseName = match[1].trim();
    const brandName = match[2].trim();
    const key = normalizeKey(baseName);
    if (!key || !brandName) continue;

    if (!brandCandidates.has(key)) {
      brandCandidates.set(key, []);
    }
    const list = brandCandidates.get(key);
    if (!list.some((item) => item.brand.toLowerCase() === brandName.toLowerCase())) {
      list.push({ brand: brandName, fullName });
    }
  }

  // 3. Match, Enrich Frontmatter & Rename Existing food-base/ Notes
  const foodFiles = app.vault.getMarkdownFiles().filter((f) => f.path.startsWith(`${FOOD_FOLDER}/`));
  let updatedCount = 0;
  let renamedCount = 0;
  let skippedConflictCount = 0;
  const updatedNotes = [];
  const multiBrandConflicts = [];

  for (const f of foodFiles) {
    const cache = app.metadataCache.getFileCache(f);
    const fm = cache?.frontmatter || {};
    if (String(fm.type || "").toLowerCase() !== "food") continue;

    const namesToCheck = [
      fm.food_name,
      f.basename,
      ...(Array.isArray(fm.aliases) ? fm.aliases : []),
    ].filter(Boolean);

    let matchedEntries = null;
    for (const candidateName of namesToCheck) {
      const key = normalizeKey(candidateName);
      if (brandCandidates.has(key)) {
        matchedEntries = brandCandidates.get(key);
        break;
      }
    }

    if (!matchedEntries || matchedEntries.length === 0) continue;

    if (matchedEntries.length > 1 && !fm.brand) {
      skippedConflictCount++;
      multiBrandConflicts.push({
        stem: f.basename,
        brands: matchedEntries.map((e) => e.brand).join(", "),
      });
      continue;
    }

    const chosen = matchedEntries[0];
    const activeBrand = fm.brand && String(fm.brand).trim() !== "" ? String(fm.brand).trim() : chosen.brand;

    // Build target branded stem preserving unit suffix "(unit)" and variant suffix "__v_N"
    const verMatch = f.basename.match(/(__v_\d+)$/i);
    const verSuffix = verMatch ? verMatch[1] : "";
    const unit = String(fm.serving_size || "serving").trim();
    const unitSuffix = unit.toLowerCase() === "serving" ? "" : ` (${sanitizeFilename(unit)})`;
    const targetStem = `${sanitizeFilename(chosen.fullName)}${unitSuffix}${verSuffix}`;
    const targetPath = `${FOOD_FOLDER}/${targetStem}.md`;

    const needsBrand = !fm.brand || String(fm.brand).trim() === "";
    const rawFoodName = fm.food_name ? String(fm.food_name).trim() : "";
    const needsRename = f.basename !== targetStem && !app.vault.getAbstractFileByPath(targetPath);

    if (needsBrand || needsRename) {
      await app.fileManager.processFrontMatter(f, (frontmatter) => {
        if (needsBrand) {
          frontmatter.brand = activeBrand;
        }
        const updatedAliases = Array.isArray(frontmatter.aliases) ? [...frontmatter.aliases] : [];
        // Keep the brandless Food Log name in aliases so future Food Log syncs match this note
        if (rawFoodName && !updatedAliases.includes(rawFoodName)) {
          updatedAliases.push(rawFoodName);
        }
        if (chosen.fullName && !updatedAliases.includes(chosen.fullName)) {
          updatedAliases.push(chosen.fullName);
        }
        if (updatedAliases.length > 0) {
          frontmatter.aliases = updatedAliases;
        }
        if (needsRename) {
          frontmatter.title = targetStem;
        }
      });

      if (needsRename) {
        await app.fileManager.renameFile(f, targetPath);
        renamedCount++;
      }

      updatedCount++;
      updatedNotes.push(`[[${needsRename ? targetStem : f.basename}]] → **${activeBrand}**${needsRename ? " *(renamed)*" : ""}`);
    }
  }

  // 4. Write Sync Log to _app/_logs/
  const LOG_FOLDER = "_app/_logs";
  if (!app.vault.getAbstractFileByPath("_app")) await app.vault.createFolder("_app");
  if (!app.vault.getAbstractFileByPath(LOG_FOLDER)) await app.vault.createFolder(LOG_FOLDER);

  const logStamp = tp.date.now("YYYY-MM-DD-HHmmss");
  const logTitle = `brand-log-${logStamp}`;
  await tp.file.move(`${LOG_FOLDER}/${logTitle}`);

  const summaryLine = `[${FOOD_FOLDER}] Brands Enriched: ${updatedCount} | Renamed: ${renamedCount} | Multi-Brand Skipped: ${skippedConflictCount}`;
  new Notice(`✅ ${summaryLine}`);
}

export async function syncDiets(rawApp, csvText, sourceFileName = "") {
  const { app, tp, pickNativeCsvFile, pickMultipleNativeCsvFiles } = createShimContext(rawApp, csvText, sourceFileName);
    // ============================================================================
  // Sync Macrofactor Diets.md — MacroFactor Program -> Obsidian Diets Sync
  // ============================================================================

  const DIET_FOLDER = "2 - food-base-diets";

  const RDA_TABLE = {
    male_19_50: {
      target_fiber_g: 38,
      max_trans_fat_g: 0,
      max_cholesterol_mg: 300,
      max_sodium_mg: 2300,
      target_potassium_mg: 3400,
      target_calcium_mg: 1000,
      target_iron_mg: 8,
      target_magnesium_mg: 420,
      target_phosphorus_mg: 700,
      target_zinc_mg: 11,
      target_copper_mg: 0.9,
      target_manganese_mg: 2.3,
      target_selenium_mcg: 55,
      target_vitamin_a_mcg: 900,
      target_vitamin_c_mg: 90,
      target_vitamin_d_mcg: 15,
      target_vitamin_e_mg: 15,
      target_vitamin_k_mcg: 120,
      target_b1_thiamine_mg: 1.2,
      target_b2_riboflavin_mg: 1.3,
      target_b3_niacin_mg: 16,
      target_b5_pantothenic_acid_mg: 5,
      target_b6_pyridoxine_mg: 1.3,
      target_b9_folate_mcg: 400,
      target_b12_cobalamin_mcg: 2.4,
      target_choline_mg: 550,
      target_omega_3_ala_g: 1.6,
      target_water_g: 3700,
    },
    female_19_50: {
      target_fiber_g: 25,
      max_trans_fat_g: 0,
      max_cholesterol_mg: 300,
      max_sodium_mg: 2300,
      target_potassium_mg: 2600,
      target_calcium_mg: 1000,
      target_iron_mg: 18,
      target_magnesium_mg: 320,
      target_phosphorus_mg: 700,
      target_zinc_mg: 8,
      target_copper_mg: 0.9,
      target_manganese_mg: 1.8,
      target_selenium_mcg: 55,
      target_vitamin_a_mcg: 700,
      target_vitamin_c_mg: 75,
      target_vitamin_d_mcg: 15,
      target_vitamin_e_mg: 15,
      target_vitamin_k_mcg: 90,
      target_b1_thiamine_mg: 1.1,
      target_b2_riboflavin_mg: 1.1,
      target_b3_niacin_mg: 14,
      target_b5_pantothenic_acid_mg: 5,
      target_b6_pyridoxine_mg: 1.3,
      target_b9_folate_mcg: 400,
      target_b12_cobalamin_mcg: 2.4,
      target_choline_mg: 425,
      target_omega_3_ala_g: 1.1,
      target_water_g: 2700,
    },
    male_51_plus: {
      target_fiber_g: 30,
      max_trans_fat_g: 0,
      max_cholesterol_mg: 300,
      max_sodium_mg: 2300,
      target_potassium_mg: 3400,
      target_calcium_mg: 1200,
      target_iron_mg: 8,
      target_magnesium_mg: 420,
      target_phosphorus_mg: 700,
      target_zinc_mg: 11,
      target_copper_mg: 0.9,
      target_manganese_mg: 2.3,
      target_selenium_mcg: 55,
      target_vitamin_a_mcg: 900,
      target_vitamin_c_mg: 90,
      target_vitamin_d_mcg: 20,
      target_vitamin_e_mg: 15,
      target_vitamin_k_mcg: 120,
      target_b1_thiamine_mg: 1.2,
      target_b2_riboflavin_mg: 1.3,
      target_b3_niacin_mg: 16,
      target_b5_pantothenic_acid_mg: 5,
      target_b6_pyridoxine_mg: 1.7,
      target_b9_folate_mcg: 400,
      target_b12_cobalamin_mcg: 2.4,
      target_choline_mg: 550,
      target_omega_3_ala_g: 1.6,
      target_water_g: 3700,
    },
    female_51_plus: {
      target_fiber_g: 21,
      max_trans_fat_g: 0,
      max_cholesterol_mg: 300,
      max_sodium_mg: 2300,
      target_potassium_mg: 2600,
      target_calcium_mg: 1200,
      target_iron_mg: 8,
      target_magnesium_mg: 320,
      target_phosphorus_mg: 700,
      target_zinc_mg: 8,
      target_copper_mg: 0.9,
      target_manganese_mg: 1.8,
      target_selenium_mcg: 55,
      target_vitamin_a_mcg: 700,
      target_vitamin_c_mg: 75,
      target_vitamin_d_mcg: 20,
      target_vitamin_e_mg: 15,
      target_vitamin_k_mcg: 90,
      target_b1_thiamine_mg: 1.1,
      target_b2_riboflavin_mg: 1.1,
      target_b3_niacin_mg: 14,
      target_b5_pantothenic_acid_mg: 5,
      target_b6_pyridoxine_mg: 1.5,
      target_b9_folate_mcg: 400,
      target_b12_cobalamin_mcg: 2.4,
      target_choline_mg: 425,
      target_omega_3_ala_g: 1.1,
      target_water_g: 2700,
    },
  };

  function computeAminoAcidTargets(weightLb) {
    const kg = (Number(weightLb) > 0 ? Number(weightLb) : 154) / 2.20462;
    const aaGrams = (mgPerKg) => Number(((mgPerKg * kg) / 1000).toFixed(2));
    return {
      target_histidine_g: aaGrams(14),
      target_isoleucine_g: aaGrams(19),
      target_leucine_g: aaGrams(42),
      target_lysine_g: aaGrams(38),
      target_methionine_g: aaGrams(10.4),
      target_cysteine_g: aaGrams(8.6),
      target_phenylalanine_g: aaGrams(19),
      target_tyrosine_g: aaGrams(14),
      target_threonine_g: aaGrams(20),
      target_tryptophan_g: aaGrams(5),
      target_valine_g: aaGrams(24),
    };
  }



  function parseProgramDate(dateStr) {
    const parts = String(dateStr || "").split("/");
    if (parts.length === 3) {
      const [m, d, y] = parts.map(Number);
      return new Date(y, m - 1, d).getTime();
    }
    const t = Date.parse(dateStr);
    return Number.isFinite(t) ? t : 0;
  }
  // 1. Locate MacroFactor Program CSV
  const vaultCsvFiles = app.vault.getFiles()
    .filter((f) => f.extension.toLowerCase() === "csv" && f.name.toLowerCase().includes("macrofactor"))
    .sort((a, b) => b.stat.mtime - a.stat.mtime);

  let csvRaw = "";
  let csvLabel = "";

  if (vaultCsvFiles.length > 0) {
    const options = [
      ...vaultCsvFiles.map((f) => `📄 Vault: ${f.path} (${new Date(f.stat.mtime).toLocaleDateString()})`),
      "📂 Browse Device (Downloads / Files app)...",
      "⏭️ Skip CSV Import",
    ];
    const values = [...vaultCsvFiles, "BROWSE_NATIVE", "SKIP"];
    const choice = await tp.system.suggester(options, values, false, "Select MacroFactor Program CSV to sync");
    if (!choice || choice === "SKIP") return;

    if (choice === "BROWSE_NATIVE") {
      const picked = await pickNativeCsvFile();
      if (!picked) { new Notice("Sync cancelled."); return; }
      csvRaw = await picked.text();
      csvLabel = picked.name;
    } else {
      csvRaw = await app.vault.read(choice);
      csvLabel = choice.name;
    }
  } else {
    new Notice("📂 Select your MacroFactor Program CSV export...");
    const picked = await pickNativeCsvFile();
    if (!picked) { new Notice("Sync cancelled (no CSV selected)."); return; }
    csvRaw = await picked.text();
    csvLabel = picked.name;
  }

  // 2. Parse Program CSV & Extract Latest Program Update Date
  const { headers, records } = parseCSV(csvRaw);
  if (!headers.includes("Program Update Date") || !headers.includes("Calories (kcal)")) {
    new Notice("❌ Invalid CSV: Expected MacroFactor Program export with 'Program Update Date' & 'Calories (kcal)'.");
    return;
  }

  let latestTimestamp = -1;
  let latestDateStr = "";
  for (const r of records) {
    const ts = parseProgramDate(r["Program Update Date"]);
    if (ts > latestTimestamp) {
      latestTimestamp = ts;
      latestDateStr = r["Program Update Date"];
    }
  }

  const latestWeekRows = records.filter((r) => r["Program Update Date"] === latestDateStr);
  if (latestWeekRows.length === 0) {
    new Notice("❌ No valid program rows found in CSV.");
    return;
  }

  // Compute daily average across the latest check-in week (supports both flat & calorie-cycled days)
  const avg = (col) => {
    const nums = latestWeekRows.map((r) => parseFloat(r[col])).filter(Number.isFinite);
    if (nums.length === 0) return 0;
    return Math.round(nums.reduce((a, b) => a + b, 0) / nums.length);
  };

  const weightVals = latestWeekRows.map((r) => parseFloat(r["Weight (lb)"])).filter(Number.isFinite);
  const syncedTargets = {
    target_kcal: avg("Calories (kcal)"),
    target_protein_g: avg("Protein (g)"),
    target_carbs_g: avg("Carbs (g)"),
    target_fat_g: avg("Fat (g)"),
    expenditure_kcal: avg("Expenditure (kcal)"),
    weight_lb: Number((weightVals.at(0) || 0).toFixed(1)),
    program_update_date: latestDateStr,
  };

  const aminoAcidTargets = syncedTargets.weight_lb > 0 ? computeAminoAcidTargets(syncedTargets.weight_lb) : null;

  // 3. Find Existing Diets with source: macrofactor
  if (!app.vault.getAbstractFileByPath(DIET_FOLDER)) {
    await app.vault.createFolder(DIET_FOLDER);
  }

  const dietFiles = app.vault.getMarkdownFiles().filter((f) => f.path.startsWith(`${DIET_FOLDER}/`));
  const syncedDiets = [];

  for (const f of dietFiles) {
    const fm = app.metadataCache.getFileCache(f)?.frontmatter || {};
    if (String(fm.type || "").toLowerCase() === "diet" && String(fm.source || "").toLowerCase() === "macrofactor") {
      syncedDiets.push(f);
    }
  }

  let actionSummary = "";
  const updatedDietNames = [];

  if (syncedDiets.length === 0) {
    // Case A: No synced diets exist -> Create default RDA diet with source: macrofactor
    const dietName = await tp.system.prompt("No MacroFactor diet found. Enter name for your new synced diet:", "MacroFactor Program");
    if (!dietName) { new Notice("Sync cancelled."); return; }
    const cleanTitle = dietName.replace(/[<>:"/\\|?*]+/g, "").trim();

    const profile = await tp.system.suggester(
      [
        "Adult Male (Ages 19–50) — NIH/FDA DRI Baseline",
        "Adult Female (Ages 19–50) — NIH/FDA DRI Baseline",
        "Adult Male (Ages 51+) — NIH/FDA DRI Baseline",
        "Adult Female (Ages 51+) — NIH/FDA DRI Baseline",
      ],
      ["male_19_50", "female_19_50", "male_51_plus", "female_51_plus"],
      false,
      "Select baseline profile for default vitamin & mineral targets"
    );
    if (!profile) return;

    const fallbackWeight = profile.startsWith("male") ? 154 : 126;
    const effectiveWeight = syncedTargets.weight_lb > 0 ? syncedTargets.weight_lb : fallbackWeight;
    const aaDefaults = computeAminoAcidTargets(effectiveWeight);

    const rdaDefaults = {
      ...RDA_TABLE[profile],
      ...aaDefaults,
      max_saturated_fat_g: Math.round((syncedTargets.target_kcal * 0.10) / 9),
    };

    const newPath = `${DIET_FOLDER}/${cleanTitle}.md`;
    const createdBody = [
      "",
      "## Decision Rules & Trade-Offs",
      "- **Protein:** ",
      "- **Carbs:** ",
      "- **Fat:** ",
      "- **Micronutrient / Timing Constraints:** ",
      "",
      "## Diet Foods",
      `*Link any food from \`food-base/\` below (e.g., \`- [[Ensure Max Protein Shake]]\`), or add \`[[\${cleanTitle}]]\` to a food's \`diets\` property, and it will appear live in the table below.*`,
      "",
      "- ",
      "",
      "![[2 - Food Diet Database.base#This Note - Diet Foods]]",
      "",
      "![[3 - Food Bank Database.base#This Note - Restock]]",
    ].join("\n");

    const createdFile = await app.vault.create(newPath, `---\n---\n${createdBody}`);
    await app.fileManager.processFrontMatter(createdFile, (fm) => {
      fm.type = "diet";
      fm.diet_name = cleanTitle;
      fm.source = "macrofactor";
      fm.dri_profile = profile;
      fm.status = "active";
      fm.created = tp.date.now("YYYY-MM-DDTHH:mm:ss");
      fm.last_synced = tp.date.now("YYYY-MM-DDTHH:mm:ss");
      fm.foods = [];
      fm.food_qtys = [];
      fm.food_bank_reorder_days = 7;
      Object.assign(fm, syncedTargets, rdaDefaults);
      if (!fm.weight_lb) fm.weight_lb = effectiveWeight;
    });

    updatedDietNames.push(cleanTitle);
    actionSummary = `Created synced diet "${cleanTitle}" (${latestDateStr}: ${syncedTargets.target_kcal} kcal | ${syncedTargets.target_protein_g}P / ${syncedTargets.target_carbs_g}C / ${syncedTargets.target_fat_g}F)`;
  } else {
    // Case B: Update all diets with source: macrofactor
    for (const f of syncedDiets) {
      await app.fileManager.processFrontMatter(f, (fm) => {
        fm.last_synced = tp.date.now("YYYY-MM-DDTHH:mm:ss");
        fm.program_update_date = syncedTargets.program_update_date;
        fm.target_kcal = syncedTargets.target_kcal;
        fm.target_protein_g = syncedTargets.target_protein_g;
        fm.target_carbs_g = syncedTargets.target_carbs_g;
        fm.target_fat_g = syncedTargets.target_fat_g;
        fm.expenditure_kcal = syncedTargets.expenditure_kcal;
        fm.weight_lb = syncedTargets.weight_lb;
        if (fm.max_saturated_fat_g !== undefined) {
          fm.max_saturated_fat_g = Math.round((syncedTargets.target_kcal * 0.10) / 9);
        }
        if (aminoAcidTargets) {
          Object.assign(fm, aminoAcidTargets);
        }
      });
      updatedDietNames.push(f.basename);
    }
    actionSummary = `Updated ${syncedDiets.length} diet(s) to ${latestDateStr}: ${syncedTargets.target_kcal} kcal | ${syncedTargets.target_protein_g}P / ${syncedTargets.target_carbs_g}C / ${syncedTargets.target_fat_g}F`;
  }

  // 4. Write Sync Log to _app/_logs/
  const LOG_FOLDER = "_app/_logs";
  if (!app.vault.getAbstractFileByPath("_app")) await app.vault.createFolder("_app");
  if (!app.vault.getAbstractFileByPath(LOG_FOLDER)) await app.vault.createFolder(LOG_FOLDER);

  const logStamp = tp.date.now("YYYY-MM-DD-HHmmss");
  const logTitle = `diet-log-${logStamp}`;
  await tp.file.move(`${LOG_FOLDER}/${logTitle}`);

  new Notice(`✅ ${actionSummary}`);
}

export async function syncBiometrics(rawApp, csvText, sourceFileName = "") {
  const { app, tp, pickNativeCsvFile, pickMultipleNativeCsvFiles } = createShimContext(rawApp, csvText, sourceFileName);
    // ============================================================================
  // Sync (3) Macrofactor Biometrics.md — One-Time MacroFactor Biometrics Importer
  // Converts MacroFactor CSV exports into:
  //   - 2 - food-base-diets-coach/_biometrics.csv
  //   - 2 - food-base-diets-coach/objectives/*.md
  // Auto-detects any combination of:
  //   Scale Weight, Trend Weight, Expenditure, Body Metrics, Fasting,
  //   Partial Logging, Food Log (daily kcal), and Goal CSVs.
  // ============================================================================

  const COACH_FOLDER = "2 - food-base-diets-coach";
  const OBJ_FOLDER = `${COACH_FOLDER}/objectives`;
  const BIO_CSV_PATH = `${COACH_FOLDER}/_biometrics.csv`;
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
  function normalizeDate(raw) {
    const s = String(raw || "").trim();
    if (!s) return "";
    const parts = s.split("/");
    if (parts.length === 3) {
      return `${parts.at(2)}-${parts.at(0).padStart(2, "0")}-${parts.at(1).padStart(2, "0")}`;
    }
    return s.slice(0, 10);
  }



  // ============================================================================
  // 1. Ensure Folders & Load Existing _biometrics.csv
  // ============================================================================
  for (const folder of [COACH_FOLDER, OBJ_FOLDER]) {
    if (!app.vault.getAbstractFileByPath(folder)) await app.vault.createFolder(folder);
  }

  let bioFile = app.vault.getAbstractFileByPath(BIO_CSV_PATH);
  if (!bioFile) {
    bioFile = await app.vault.create(BIO_CSV_PATH, `${BASE_BIO_HEADERS.join(",")}\n`);
  }
  const { headers: existingHeaders, records: existingRecords } = parseCSV(await app.vault.read(bioFile));
  const allHeaders = [...new Set([...BASE_BIO_HEADERS, ...existingHeaders])];
  const byDate = new Map(existingRecords.map((r) => [r.date, r]));

  const getOrCreateRow = (isoDate) => {
    if (!byDate.has(isoDate)) {
      byDate.set(isoDate, { date: isoDate });
    }
    return byDate.get(isoDate);
  };

  // ============================================================================
  // 2. Select One or More MacroFactor CSV Files (Native Multi-Select or Vault)
  // ============================================================================
  const sourceMode = await tp.system.suggester(
    [
      "📂 Select One or Multiple MacroFactor CSV Files from Device...",
      "📄 Import All MacroFactor CSVs Currently Inside Vault",
    ],
    ["native", "vault"],
    false,
    "Import MacroFactor Biometrics & Goal CSVs"
  );

  if (!sourceMode) return;

  const csvPayloads = []; // { name, text }
  if (sourceMode === "native") {
    const picked = await pickMultipleNativeCsvFiles();
    for (const f of picked) {
      csvPayloads.push({ name: f.name, text: await f.text() });
    }
  } else {
    const vaultCsvs = app.vault.getFiles().filter((f) => f.extension.toLowerCase() === "csv");
    for (const f of vaultCsvs) {
      csvPayloads.push({ name: f.name, text: await app.vault.read(f) });
    }
  }

  if (csvPayloads.length === 0) {
    new Notice("⚠️ No CSV files selected.");
    return;
  }
  // ============================================================================
  // 3. Parse Each CSV by Header Signature & Merge Into Canonical Format
  // ============================================================================
  let importedGoals = 0;
  let touchedDates = new Set();
  const processedSources = [];
  const dailyFoodKcal = new Map();

  for (const payload of csvPayloads) {
    const { headers, records } = parseCSV(payload.text);
    if (records.length === 0) continue;

    const hSet = new Set(headers.map((h) => h.toLowerCase()));

    // A. Expenditure CSV (Date, Expenditure)
    if (hSet.has("date") && hSet.has("expenditure")) {
      processedSources.push(`${payload.name} (Expenditure)`);
      for (const r of records) {
        const d = normalizeDate(r["Date"]);
        const exp = parseFloat(r["Expenditure"]);
        if (!d || !Number.isFinite(exp)) continue;
        getOrCreateRow(d).expenditure_kcal = String(Math.round(exp));
        touchedDates.add(d);
      }
    }

    // B. Trend Weight CSV (Date, Trend Weight (lb))
    if (hSet.has("date") && hSet.has("trend weight (lb)")) {
      processedSources.push(`${payload.name} (Trend Weight)`);
      for (const r of records) {
        const d = normalizeDate(r["Date"]);
        const tw = parseFloat(r["Trend Weight (lb)"]);
        if (!d || !Number.isFinite(tw)) continue;
        getOrCreateRow(d).trend_weight_lb = tw.toFixed(2);
        touchedDates.add(d);
      }
    }

    // C. Scale Weight CSV (Date, Weight (lb), Fat Percent)
    if (hSet.has("date") && hSet.has("weight (lb)")) {
      processedSources.push(`${payload.name} (Scale Weight)`);
      for (const r of records) {
        const d = normalizeDate(r["Date"]);
        const w = parseFloat(r["Weight (lb)"]);
        const bf = parseFloat(r["Fat Percent"]);
        if (!d) continue;
        const row = getOrCreateRow(d);
        if (Number.isFinite(w) && w > 0) row.scale_weight_lb = w.toFixed(2);
        if (Number.isFinite(bf) && bf > 0) row.body_fat_pct = bf.toFixed(1);
        touchedDates.add(d);
      }
    }

    // D. Body Metrics CSV (Date, Visual Body Fat Assessment, Waist (in), Chest (in), etc.)
    if (hSet.has("date") && (hSet.has("visual body fat assessment") || hSet.has("waist (in)"))) {
      processedSources.push(`${payload.name} (Body Metrics)`);
      for (const r of records) {
        const d = normalizeDate(r["Date"]);
        if (!d) continue;
        const row = getOrCreateRow(d);
        const vbf = parseFloat(r["Visual Body Fat Assessment"]);
        const waist = parseFloat(r["Waist (in)"]);
        if (Number.isFinite(vbf) && vbf > 0 && !row.body_fat_pct) row.body_fat_pct = vbf.toFixed(1);
        if (Number.isFinite(waist) && waist > 0) row.waist_in = waist.toFixed(1);

        // Import any other populated body measurements as snake_case columns
        for (const h of headers) {
          if (["Date", "Visual Body Fat Assessment", "Waist (in)"].includes(h)) continue;
          const val = (r[h] || "").trim();
          if (!val) continue;
          const col = h.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_\$/g, "");
          if (!allHeaders.includes(col)) allHeaders.push(col);
          row[col] = val;
        }
        touchedDates.add(d);
      }
    }

    // E. Fasting CSV (Date, Fasting)
    if (hSet.has("date") && hSet.has("fasting")) {
      processedSources.push(`${payload.name} (Fasting)`);
      for (const r of records) {
        const d = normalizeDate(r["Date"]);
        const val = (r["Fasting"] || "").trim().toLowerCase();
        if (!d || !val) continue;
        getOrCreateRow(d).fasting = val === "yes" ? "yes" : "no";
        touchedDates.add(d);
      }
    }

    // F. Partial Logging CSV (Date, Partial Logging)
    if (hSet.has("date") && hSet.has("partial logging")) {
      processedSources.push(`${payload.name} (Partial Logging)`);
      for (const r of records) {
        const d = normalizeDate(r["Date"]);
        const val = (r["Partial Logging"] || "").trim().toLowerCase();
        if (!d || !val) continue;
        getOrCreateRow(d).partial_logging = val === "yes" ? "yes" : "no";
        touchedDates.add(d);
      }
    }

    // G. Food Log CSV (Date, Food Name, Calories (kcal)) -> aggregate daily intake_kcal
    if (hSet.has("date") && hSet.has("food name") && hSet.has("calories (kcal)")) {
      processedSources.push(`${payload.name} (Daily Intake)`);
      for (const r of records) {
        const d = normalizeDate(r["Date"]);
        const kcal = parseFloat(r["Calories (kcal)"]);
        if (!d || !Number.isFinite(kcal) || kcal <= 0) continue;
        dailyFoodKcal.set(d, (dailyFoodKcal.get(d) || 0) + kcal);
      }
    }

    // H. Goal CSV (Goal, Status, Start Date, Goal Weight (lb), Goal Rate per Week (%), ...)
    if (hSet.has("goal") && hSet.has("goal weight (lb)")) {
      processedSources.push(`${payload.name} (Objectives)`);
      for (const r of records) {
        const goalLabel = (r["Goal"] || "Objective").trim();
        const rawStatus = (r["Status"] || "In Progress").trim().toLowerCase();
        const startIso = normalizeDate(r["Start Date"]) || tp.date.now("YYYY-MM-DD");
        const targetW = parseFloat(r["Goal Weight (lb)"]) || 0;
        const ratePct = parseFloat(r["Goal Rate per Week (%)"]) || 0;
        const startTrend = parseFloat(r["Starting Trend Weight (lb)"]) || parseFloat(r["Starting Scale Weight (lb)"]) || 0;
        const endTrend = parseFloat(r["Ending Trend Weight (lb)"]) || startTrend;

        const objType = goalLabel.toLowerCase().includes("gain")
          ? "gain"
          : goalLabel.toLowerCase().includes("los")
          ? "lose"
          : "maintain";
        const status = rawStatus === "in progress" ? "active" : "completed";
        const title = sanitizeFilename(`${goalLabel} (${startIso})`);
        const objPath = `${OBJ_FOLDER}/${title}.md`;

        let objFile = app.vault.getAbstractFileByPath(objPath);
        if (!objFile) {
          objFile = await app.vault.create(objPath, "---\n---\n");
        }
        await app.fileManager.processFrontMatter(objFile, (fm) => {
          fm.type = "diet-objective";
          fm.status = status;
          fm.objective_type = objType;
          if (fm.linked_diet === undefined) fm.linked_diet = "";
          fm.start_date = startIso;
          fm.starting_trend_weight_lb = startTrend;
          fm.current_trend_weight_lb = endTrend;
          fm.objective_weight_lb = targetW;
          fm.objective_rate_pct_wk = objType === "lose" && ratePct > 0 ? -ratePct : ratePct;
          if (fm.checkin_day === undefined) fm.checkin_day = "Sunday";
        });
        importedGoals++;
      }
    }
  }

  for (const [d, totalKcal] of dailyFoodKcal.entries()) {
    getOrCreateRow(d).intake_kcal = String(Math.round(totalKcal));
    touchedDates.add(d);
  }

  // ============================================================================
  // 4. Write Sorted _biometrics.csv
  // ============================================================================
  const sortedRows = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  const csvOut = [
    allHeaders.join(","),
    ...sortedRows.map((r) => allHeaders.map((h) => csvEscape(r[h] ?? "")).join(",")),
  ].join("\n") + "\n";
  await app.vault.modify(bioFile, csvOut);

  // ============================================================================
  // 5. Write Import Log to _app/_logs/
  // ============================================================================
  if (!app.vault.getAbstractFileByPath("_app")) await app.vault.createFolder("_app");
  if (!app.vault.getAbstractFileByPath(LOG_FOLDER)) await app.vault.createFolder(LOG_FOLDER);

  const nowIso = tp.date.now("YYYY-MM-DDTHH:mm:ss");
  const stamp = tp.date.now("YYYY-MM-DD-HHmmss");
  const logTitle = `biometrics-import-${stamp}`;
  await tp.file.move(`${LOG_FOLDER}/${logTitle}`);

  const summary = `[biometrics-import] Dates Updated: ${touchedDates.size} | Total Rows: ${sortedRows.length} | Objectives Imported: ${importedGoals}`;
  new Notice(`✅ ${summary}`);
}
