<%*
const { initModalShell, makeField } = await import(app.vault.adapter.getResourcePath("_app/_templater_lib/modal.mjs"));
const { sanitizeFilename, extractLinkStem, csvEscape, parseCSV } = await import(app.vault.adapter.getResourcePath("_app/_templater_lib/critical.mjs"));
const { syncDietCoach } = await import(app.vault.adapter.getResourcePath("_app/_templater_lib/food-base-diets-coach.mjs"));

const FOOD_FOLDER = "1 - food-base";
const DIET_FOLDER = "2 - food-base-diets";
const COACH_FOLDER = "2 - food-base-diets-coach";
const OBJ_FOLDER = `${COACH_FOLDER}/objectives`;
const PHOTO_FOLDER = `${COACH_FOLDER}/photos`;
const BIO_CSV_PATH = `${COACH_FOLDER}/_biometrics.csv`;
const DIET_SETTINGS_PATH = `${DIET_FOLDER}/_settings.md`;
const COACH_SETTINGS_PATH = `${COACH_FOLDER}/_settings.md`;

const BASE_BIO_HEADERS = [
  "date", "scale_weight_lb", "trend_weight_lb", "expenditure_kcal", "intake_kcal",
  "body_fat_pct", "waist_in", "fasting", "partial_logging", "photos", "notes",
];

for (const folder of [DIET_FOLDER, COACH_FOLDER, OBJ_FOLDER, PHOTO_FOLDER]) {
  if (!app.vault.getAbstractFileByPath(folder)) await app.vault.createFolder(folder);
}

const dietSettingsFile = app.vault.getAbstractFileByPath(DIET_SETTINGS_PATH);
const dietSettingsFm = dietSettingsFile ? (app.metadataCache.getFileCache(dietSettingsFile)?.frontmatter || {}) : {};
const dietBaseName = extractLinkStem(dietSettingsFm["feature-base"]) || "2 - Food Diet Database";

// Read active Coach Objective (if any) so new Diets auto-inherit current macro targets
const coachSettingsFile = app.vault.getAbstractFileByPath(COACH_SETTINGS_PATH);
const coachSettingsFm = coachSettingsFile ? (app.metadataCache.getFileCache(coachSettingsFile)?.frontmatter || {}) : {};
const activeObjStem = extractLinkStem(coachSettingsFm.active_objective || "");
const activeObjFile = activeObjStem ? app.vault.getAbstractFileByPath(`${OBJ_FOLDER}/${activeObjStem}.md`) : null;
const activeObjFm = activeObjFile ? (app.metadataCache.getFileCache(activeObjFile)?.frontmatter || {}) : {};

let bioFile = app.vault.getAbstractFileByPath(BIO_CSV_PATH);
if (!bioFile) {
  bioFile = await app.vault.create(BIO_CSV_PATH, `${BASE_BIO_HEADERS.join(",")}\n`);
}
const { headers: existingHeaders, records: bioRecords } = parseCSV(await app.vault.read(bioFile));
const allHeaders = [...new Set([...BASE_BIO_HEADERS, ...existingHeaders])];
const byDate = new Map(bioRecords.map((r) => [r.date, r]));

const availableFoods = [];
for (const f of app.vault.getMarkdownFiles().filter((x) => x.path.startsWith(`${FOOD_FOLDER}/`))) {
  const fm = app.metadataCache.getFileCache(f)?.frontmatter || {};
  if (fm.type !== "food") continue;
  if (fm.version_status && fm.version_status !== "latest") continue;
  availableFoods.push({
    stem: f.basename,
    unit: String(fm.serving_unit || fm.serving_size || "serving").trim(),
    kcal: Number(fm.calories_kcal) || 0,
    protein: Number(fm.protein_g) || 0,
  });
}
availableFoods.sort((a, b) => a.stem.localeCompare(b.stem));

const existingDiets = [];
for (const f of app.vault.getMarkdownFiles().filter((x) => x.path.startsWith(`${DIET_FOLDER}/`) && !x.path.startsWith(`${COACH_FOLDER}/`))) {
  const fm = app.metadataCache.getFileCache(f)?.frontmatter || {};
  if (fm.type !== "diet") continue;
  existingDiets.push({ stem: f.basename, file: f, fm });
}
existingDiets.sort((a, b) => a.stem.localeCompare(b.stem));

const CORE_DIET_TARGETS = [
  ["target_kcal", "Target Calories (kcal)", activeObjFm.target_kcal || 2000],
  ["target_protein_g", "Target Protein (g)", activeObjFm.target_protein_g || 150],
  ["target_carbs_g", "Target Carbs (g)", activeObjFm.target_carbs_g || 200],
  ["target_fat_g", "Target Fat (g)", activeObjFm.target_fat_g || 65],
  ["target_fiber_g", "Target Fiber (g)", 38],
  ["max_sugars_g", "Max Sugars (g)", 50],
  ["max_added_sugars_g", "Max Added Sugars (g)", 25],
  ["max_saturated_fat_g", "Max Saturated Fat (g)", 20],
  ["max_trans_fat_g", "Max Trans Fat (g)", 0],
  ["max_cholesterol_mg", "Max Cholesterol (mg)", 300],
  ["max_sodium_mg", "Max Sodium (mg)", 2300],
  ["target_potassium_mg", "Target Potassium (mg)", 3400],
  ["target_calcium_mg", "Target Calcium (mg)", 1000],
  ["target_iron_mg", "Target Iron (mg)", 8],
  ["target_magnesium_mg", "Target Magnesium (mg)", 420],
  ["target_vitamin_d_mcg", "Target Vitamin D (mcg)", 15],
];

const EXTRA_DIET_TARGETS = [
  ["max_sugar_alcohols_g", "Max Sugar Alcohols (g)", 0],
  ["target_starch_g", "Target Starch (g)", 0],
  ["target_monounsaturated_fat_g", "Target Monounsaturated Fat (g)", 25],
  ["target_polyunsaturated_fat_g", "Target Polyunsaturated Fat (g)", 15],
  ["target_omega_3_g", "Target Omega-3 (g)", 1.6],
  ["target_omega_3_ala_g", "Target Omega-3 ALA (g)", 1.6],
  ["target_omega_3_epa_g", "Target Omega-3 EPA (g)", 0.25],
  ["target_omega_3_dha_g", "Target Omega-3 DHA (g)", 0.25],
  ["target_omega_6_g", "Target Omega-6 (g)", 17],
  ["target_phosphorus_mg", "Target Phosphorus (mg)", 700],
  ["target_zinc_mg", "Target Zinc (mg)", 11],
  ["target_copper_mg", "Target Copper (mg)", 0.9],
  ["target_manganese_mg", "Target Manganese (mg)", 2.3],
  ["target_selenium_mcg", "Target Selenium (mcg)", 55],
  ["target_vitamin_a_mcg", "Target Vitamin A (mcg)", 900],
  ["target_vitamin_c_mg", "Target Vitamin C (mg)", 90],
  ["target_vitamin_e_mg", "Target Vitamin E (mg)", 15],
  ["target_vitamin_k_mcg", "Target Vitamin K (mcg)", 120],
  ["target_b1_thiamine_mg", "Target B1 Thiamine (mg)", 1.2],
  ["target_b2_riboflavin_mg", "Target B2 Riboflavin (mg)", 1.3],
  ["target_b3_niacin_mg", "Target B3 Niacin (mg)", 16],
  ["target_b5_pantothenic_acid_mg", "Target B5 Pantothenic (mg)", 5],
  ["target_b6_pyridoxine_mg", "Target B6 Pyridoxine (mg)", 1.3],
  ["target_b9_folate_mcg", "Target B9 Folate (mcg)", 400],
  ["target_b12_cobalamin_mcg", "Target B12 Cobalamin (mcg)", 2.4],
  ["target_choline_mg", "Target Choline (mg)", 550],
  ["target_cysteine_g", "Target Cysteine (g)", 0.5],
  ["target_histidine_g", "Target Histidine (g)", 0.7],
  ["target_isoleucine_g", "Target Isoleucine (g)", 1.4],
  ["target_leucine_g", "Target Leucine (g)", 2.7],
  ["target_lysine_g", "Target Lysine (g)", 2.1],
  ["target_methionine_g", "Target Methionine (g)", 0.7],
  ["target_phenylalanine_g", "Target Phenylalanine (g)", 1.1],
  ["target_threonine_g", "Target Threonine (g)", 1.0],
  ["target_tryptophan_g", "Target Tryptophan (g)", 0.3],
  ["target_tyrosine_g", "Target Tyrosine (g)", 1.1],
  ["target_valine_g", "Target Valine (g)", 1.8],
  ["target_water_g", "Target Water (g)", 3000],
  ["max_caffeine_mg", "Max Caffeine (mg)", 400],
  ["max_alcohol_g", "Max Alcohol (g)", 0],
];

const todayIso = tp.date.now("YYYY-MM-DD");
const existingToday = byDate.get(todayIso) || {};
const latestRow = [...bioRecords].sort((a, b) => a.date.localeCompare(b.date)).at(-1) || {};

const cleanupSelf = () => {
  const selfFile = tp.config.target_file;
  if (selfFile && app.vault.getAbstractFileByPath(selfFile.path)) {
    setTimeout(() => { app.vault.trash(selfFile, true).catch(() => {}); }, 150);
  }
};

const { Modal } = tp.obsidian;

class FoodBaseDietsModal extends Modal {
  constructor(app) {
    super(app);
    this.targetInputs = new Map();
    this.foodRows = [];
    this.customMarkers = [];
    this.selectedPhotos = [];
  }

  onOpen() {
    const contentEl = initModalShell(this, "Food Base Diets");

    // 2x2 Tab Grid: Row 1 = Diets + Biometrics | Row 2 = Objective + Sync
    const tabs = contentEl.createDiv("fb-tabs");
    tabs.style.display = "grid";
    tabs.style.gridTemplateColumns = "repeat(2, minmax(0, 1fr))";
    tabs.style.gap = "8px";

    const tabDiets = tabs.createEl("button", { text: "📋 Diets", cls: "fb-tab active" });
    const tabBio = tabs.createEl("button", { text: "📊 Biometrics", cls: "fb-tab" });
    const tabObj = tabs.createEl("button", { text: "🎯 Objective", cls: "fb-tab" });
    const tabSync = tabs.createEl("button", { text: "🔄 Sync", cls: "fb-tab" });

    const dietPane = contentEl.createDiv();
    const bioPane = contentEl.createDiv();
    const objPane = contentEl.createDiv();
    const syncPane = contentEl.createDiv();
    bioPane.style.display = "none";
    objPane.style.display = "none";
    syncPane.style.display = "none";

    const activate = (activeBtn, activePane) => {
      for (const b of [tabDiets, tabBio, tabObj, tabSync]) b.classList.toggle("active", b === activeBtn);
      for (const p of [dietPane, bioPane, objPane, syncPane]) p.style.display = p === activePane ? "block" : "none";
    };

    tabDiets.onclick = () => activate(tabDiets, dietPane);
    tabBio.onclick = () => activate(tabBio, bioPane);
    tabObj.onclick = () => activate(tabObj, objPane);
    tabSync.onclick = () => activate(tabSync, syncPane);

    const addInput = (parent, label, type, value, placeholder = "", full = false) => {
      const wrap = parent.createDiv(`fb-field${full ? " full" : ""}`);
      wrap.createEl("label", { text: label });
      const inp = wrap.createEl("input");
      inp.type = type;
      inp.value = value ?? "";
      if (placeholder) inp.placeholder = placeholder;
      return inp;
    };

    // ========================================================================
    // TAB 1: DIETS (DEFAULT)
    // ========================================================================
    const topGrid = dietPane.createDiv("fb-grid-2");
    const modeSel = makeField(topGrid, "Select Diet to Edit or Create New", true).createEl("select");
    modeSel.createEl("option", { text: "➕ Create New Diet..." }).value = "__NEW__";
    for (const d of existingDiets) {
      const opt = modeSel.createEl("option", { text: `🥗 ${d.stem} (${d.fm.status || "active"})` });
      opt.value = d.stem;
    }

    const nameWrap = makeField(topGrid, "New Diet Name *");
    const nameInp = nameWrap.createEl("input");
    nameInp.placeholder = "e.g., Lean Gain Menu";

    const statusSel = makeField(topGrid, "Status").createEl("select");
    for (const st of ["active", "draft", "archived"]) {
      const opt = statusSel.createEl("option", { text: st });
      opt.value = st;
    }

    const reorderInp = makeField(topGrid, "Food Bank Reorder Buffer (days)").createEl("input");
    reorderInp.type = "number";
    reorderInp.step = "1";
    reorderInp.value = "7";

    const foodBar = dietPane.createDiv("fb-section-bar");
    foodBar.createDiv({ text: "Diet Foods & Daily Quantities", cls: "fb-section-title" });
    const addFoodBtn = foodBar.createEl("button", { text: "+ Add Food", cls: "fb-btn" });
    addFoodBtn.type = "button";

    const liveSumEl = dietPane.createDiv({ text: "Current Food List Sum: 0 kcal | 0g protein", cls: "fb-live-badge" });
    const foodListWrap = dietPane.createDiv();

    const updateLiveSum = () => {
      let sumKcal = 0;
      let sumPro = 0;
      const foodMap = new Map(availableFoods.map((f) => [f.stem, f]));
      for (const r of this.foodRows) {
        const info = foodMap.get(r.fSel.value);
        const q = parseFloat(r.qInp.value) || 0;
        if (info && q > 0) {
          sumKcal += info.kcal * q;
          sumPro += info.protein * q;
        }
      }
      liveSumEl.textContent = `Current Food List Sum: ${Math.round(sumKcal)} kcal | ${sumPro.toFixed(1)}g protein`;
    };

    const addFoodRow = (presetStem = "", presetQty = 1) => {
      const rowEl = foodListWrap.createDiv("fb-food-row fb-card");
      const fSel = makeField(rowEl, "Food").createEl("select");
      if (availableFoods.length === 0) {
        fSel.createEl("option", { text: "(No foods in 1 - food-base/)" }).value = "";
      } else {
        for (const f of availableFoods) {
          const opt = fSel.createEl("option", { text: `${f.stem} [${f.unit}]` });
          opt.value = f.stem;
        }
        if (presetStem) fSel.value = presetStem;
      }

      const qInp = makeField(rowEl, "Daily Qty").createEl("input");
      qInp.type = "number";
      qInp.step = "any";
      qInp.value = String(presetQty ?? 1);

      const entry = { rowEl, fSel, qInp };
      this.foodRows.push(entry);

      fSel.onchange = updateLiveSum;
      qInp.oninput = updateLiveSum;

      const delBtn = rowEl.createEl("button", { text: "✕", cls: "fb-btn fb-btn-icon" });
      delBtn.type = "button";
      delBtn.onclick = () => {
        this.foodRows = this.foodRows.filter((x) => x !== entry);
        rowEl.remove();
        updateLiveSum();
      };
      updateLiveSum();
    };

    addFoodBtn.onclick = () => addFoodRow();

    const targetBar = dietPane.createDiv("fb-section-bar");
    targetBar.createDiv({ text: "Macro & Micronutrient Targets", cls: "fb-section-title" });
    const btnGroup = targetBar.createDiv();
    btnGroup.style.display = "flex";
    btnGroup.style.gap = "6px";

    const fillRdaBtn = btnGroup.createEl("button", { text: "Fill All Default RDAs", cls: "fb-btn" });
    fillRdaBtn.type = "button";
    fillRdaBtn.onclick = () => {
      for (const { inp, rda } of this.targetInputs.values()) inp.value = String(rda);
    };

    const zeroAllBtn = btnGroup.createEl("button", { text: "Set All to 0", cls: "fb-btn" });
    zeroAllBtn.type = "button";
    zeroAllBtn.onclick = () => {
      for (const { inp } of this.targetInputs.values()) inp.value = "0";
    };

    dietPane.createDiv({
      text: activeObjStem
        ? `Blank fields default to your active Coach objective (${activeObjStem}) or RDAs when saved.`
        : "Blank fields default to their RDA placeholder when saved. Explicitly entering 0 keeps 0.",
      cls: "fb-modal-subtitle",
    });

    const coreGrid = dietPane.createDiv("fb-grid-4");
    for (const [key, label, rda] of CORE_DIET_TARGETS) {
      const inp = makeField(coreGrid, label).createEl("input");
      inp.type = "number";
      inp.step = "any";
      inp.placeholder = String(rda);
      this.targetInputs.set(key, { inp, rda });
    }

    const details = dietPane.createEl("details");
    const summary = details.createEl("summary", { text: "All Remaining Vitamin, Mineral, Fatty Acid & Amino Acid Targets (40 fields)" });
    summary.style.cursor = "pointer";
    summary.style.fontWeight = "600";
    summary.style.fontSize = "12px";
    summary.style.margin = "8px 0";

    const extraGrid = details.createDiv("fb-grid-4");
    for (const [key, label, rda] of EXTRA_DIET_TARGETS) {
      const inp = makeField(extraGrid, label).createEl("input");
      inp.type = "number";
      inp.step = "any";
      inp.placeholder = String(rda);
      this.targetInputs.set(key, { inp, rda });
    }

    const loadSelectedDiet = () => {
      foodListWrap.empty();
      this.foodRows = [];

      if (modeSel.value === "__NEW__") {
        nameWrap.style.display = "flex";
        nameInp.value = "";
        statusSel.value = "active";
        reorderInp.value = "7";
        for (const { inp } of this.targetInputs.values()) inp.value = "";
        addFoodRow();
        updateLiveSum();
        return;
      }

      nameWrap.style.display = "none";
      const found = existingDiets.find((d) => d.stem === modeSel.value);
      if (!found) return;
      const fm = found.fm;
      statusSel.value = String(fm.status || "active");
      reorderInp.value = String(fm.food_bank_reorder_days || 7);

      const rawFoods = Array.isArray(fm.foods) ? fm.foods : [];
      const rawQtys = Array.isArray(fm.food_qtys) ? fm.food_qtys : [];
      if (rawFoods.length === 0) {
        addFoodRow();
      } else {
        for (let i = 0; i < rawFoods.length; i++) {
          const stem = extractLinkStem(rawFoods.at(i));
          const q = Number(rawQtys.at(i)) || 1;
          addFoodRow(stem, q);
        }
      }

      for (const [key, { inp }] of this.targetInputs.entries()) {
        inp.value = fm[key] !== undefined && fm[key] !== null ? String(fm[key]) : "";
      }
      updateLiveSum();
    };

    modeSel.onchange = loadSelectedDiet;
    loadSelectedDiet();

    const dietActions = dietPane.createDiv("fb-actions");
    dietActions.createEl("button", { text: "Cancel", cls: "fb-btn" }).onclick = () => this.close();
    dietActions.createEl("button", { text: "Save Diet", cls: "fb-btn fb-btn-primary" }).onclick = async () => {
      const isNew = modeSel.value === "__NEW__";
      let targetFile = null;
      let cleanName = "";

      if (isNew) {
        cleanName = sanitizeFilename(nameInp.value);
        if (!cleanName) {
          new Notice("❌ Diet Name is required.");
          return;
        }
        const notePath = `${DIET_FOLDER}/${cleanName}.md`;
        if (app.vault.getAbstractFileByPath(notePath)) {
          new Notice(`⚠️ Diet "${cleanName}.md" already exists.`);
          return;
        }
        const body = `---\n---\n\n## Diet Foods\n![[${dietBaseName}.base#This Note - Diet Foods]]\n`;
        targetFile = await app.vault.create(notePath, body);
      } else {
        const found = existingDiets.find((d) => d.stem === modeSel.value);
        if (!found) return;
        targetFile = found.file;
        cleanName = found.stem;
      }

      const finalFoods = [];
      const finalQtys = [];
      for (const r of this.foodRows) {
        const stem = r.fSel.value.trim();
        const q = parseFloat(r.qInp.value);
        if (!stem || !Number.isFinite(q) || q <= 0) continue;
        finalFoods.push(`[[${stem}]]`);
        finalQtys.push(q);
      }

      await app.fileManager.processFrontMatter(targetFile, (fm) => {
        fm.type = "diet";
        if (isNew) fm.source = "manual";
        fm.status = statusSel.value;
        fm.foods = finalFoods;
        fm.food_qtys = finalQtys;
        fm.food_bank_reorder_days = Math.max(1, parseInt(reorderInp.value, 10) || 7);

        for (const [key, { inp, rda }] of this.targetInputs.entries()) {
          const raw = inp.value.trim();
          if (raw === "") {
            fm[key] = rda;
          } else {
            const parsed = parseFloat(raw);
            fm[key] = Number.isFinite(parsed) ? parsed : rda;
          }
        }
      });

      this.close();
      new Notice(`✅ Saved diet: ${cleanName} (${finalFoods.length} food(s))`);
    };

    // ========================================================================
    // TAB 2: BIOMETRICS & PHOTOS
    // ========================================================================
    const grid = bioPane.createDiv("fb-grid-2");
    const dateInp = addInput(grid, "Date (YYYY-MM-DD)", "date", todayIso);
    const weightInp = addInput(grid, "Scale Weight (lb)", "number", existingToday.scale_weight_lb || "", latestRow.scale_weight_lb || "150.0");
    weightInp.step = "0.1";
    const bfInp = addInput(grid, "Body Fat (%)", "number", existingToday.body_fat_pct || "", "12.5");
    bfInp.step = "0.1";
    const waistInp = addInput(grid, "Waist (in)", "number", existingToday.waist_in || "", "30.0");
    waistInp.step = "0.1";
    const intakeInp = addInput(grid, "Daily Intake Override (kcal — optional)", "number", existingToday.intake_kcal || "", "Leave blank to read from Food Log");
    const notesInp = addInput(grid, "Notes", "text", existingToday.notes || "", "Morning fasted, high sodium meal yesterday...", false);

    const checks = bioPane.createDiv("fb-checks");
    const fastLbl = checks.createEl("label");
    const fastChk = fastLbl.createEl("input");
    fastChk.type = "checkbox";
    fastChk.checked = (existingToday.fasting || "").toLowerCase() === "yes";
    fastLbl.appendText(" Fasting day");

    const partLbl = checks.createEl("label");
    const partChk = partLbl.createEl("input");
    partChk.type = "checkbox";
    partChk.checked = (existingToday.partial_logging || "").toLowerCase() === "yes";
    partLbl.appendText(" Partial food logging");

    bioPane.createDiv({ text: "📸 Progress Photos (saved to 2 - food-base-diets-coach/photos/)", cls: "fb-section-title" });
    const photoInp = bioPane.createEl("input");
    photoInp.type = "file";
    photoInp.accept = "image/*";
    photoInp.multiple = true;
    const photoStatus = bioPane.createDiv({ text: existingToday.photos ? `Existing: ${existingToday.photos}` : "No photos selected" });
    photoStatus.style.fontSize = "12px";
    photoStatus.style.color = "var(--text-muted)";
    photoStatus.style.marginTop = "4px";
    photoInp.onchange = () => {
      this.selectedPhotos = Array.from(photoInp.files || []);
      photoStatus.textContent = this.selectedPhotos.length > 0
        ? `Selected ${this.selectedPhotos.length} photo(s): ${this.selectedPhotos.map((f) => f.name).join(", ")}`
        : "No photos selected";
    };

    bioPane.createDiv({ text: "🧪 Custom Biomarkers & Measurements", cls: "fb-section-title" });
    const markerList = bioPane.createDiv();
    const addMarkerBtn = bioPane.createEl("button", { text: "+ Add Custom Marker", cls: "fb-btn" });
    addMarkerBtn.type = "button";
    addMarkerBtn.onclick = () => {
      const row = markerList.createDiv("fb-row");
      const kInp = row.createEl("input");
      kInp.placeholder = "metric_name (e.g. testosterone_ng_dl)";
      kInp.style.flex = "2";
      const vInp = row.createEl("input");
      vInp.placeholder = "value (e.g. 720)";
      vInp.style.flex = "1";
      const delBtn = row.createEl("button", { text: "✕", cls: "fb-btn" });
      const entry = { kInp, vInp };
      this.customMarkers.push(entry);
      delBtn.onclick = () => {
        this.customMarkers = this.customMarkers.filter((x) => x !== entry);
        row.remove();
      };
    };

    const bioActions = bioPane.createDiv("fb-actions");
    bioActions.createEl("button", { text: "Cancel", cls: "fb-btn" }).onclick = () => this.close();
    bioActions.createEl("button", { text: "Save", cls: "fb-btn fb-btn-primary" }).onclick = async () => {
      const d = (dateInp.value || todayIso).trim();
      const prev = byDate.get(d) || {};

      const savedLinks = prev.photos ? prev.photos.split(";").map((x) => x.trim()).filter(Boolean) : [];
      for (let i = 0; i < this.selectedPhotos.length; i++) {
        const file = this.selectedPhotos[i];
        const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
        const imgName = `${d}-progress-${savedLinks.length + 1}.${ext}`;
        const imgPath = `${PHOTO_FOLDER}/${imgName}`;
        const buf = await file.arrayBuffer();
        const existingImg = app.vault.getAbstractFileByPath(imgPath);
        if (existingImg) {
          await app.vault.modifyBinary(existingImg, buf);
        } else {
          await app.vault.createBinary(imgPath, buf);
        }
        savedLinks.push(`[[${imgName}]]`);
      }

      const updatedRow = {
        ...prev,
        date: d,
        scale_weight_lb: weightInp.value.trim() || prev.scale_weight_lb || "",
        trend_weight_lb: prev.trend_weight_lb || "",
        expenditure_kcal: prev.expenditure_kcal || "",
        intake_kcal: intakeInp.value.trim() || prev.intake_kcal || "",
        body_fat_pct: bfInp.value.trim() || prev.body_fat_pct || "",
        waist_in: waistInp.value.trim() || prev.waist_in || "",
        fasting: fastChk.checked ? "yes" : "no",
        partial_logging: partChk.checked ? "yes" : "no",
        photos: savedLinks.join("; "),
        notes: notesInp.value.trim(),
      };

      for (const m of this.customMarkers) {
        const key = m.kInp.value.trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_");
        const val = m.vInp.value.trim();
        if (!key || !val) continue;
        if (!allHeaders.includes(key)) allHeaders.push(key);
        updatedRow[key] = val;
      }

      byDate.set(d, updatedRow);
      const sortedRows = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
      const csvOut = [
        allHeaders.join(","),
        ...sortedRows.map((r) => allHeaders.map((h) => csvEscape(r[h] ?? "")).join(",")),
      ].join("\n") + "\n";

      await app.vault.modify(bioFile, csvOut);
      this.close();
      await syncDietCoach(app);
      new Notice(`✅ Saved biometrics for ${d} & updated linked diet macros.`);
    };

    // ========================================================================
    // TAB 3: SET OBJECTIVE
    // ========================================================================
    const objGrid = objPane.createDiv("fb-grid-2");
    const objNameInp = addInput(objGrid, "Objective Title", "text", "", "Lean Gain to 133 lb", true);

    const typeWrap = objGrid.createDiv("fb-field");
    typeWrap.createEl("label", { text: "Objective Type" });
    const typeSel = typeWrap.createEl("select");
    for (const [val, lbl] of [["gain", "Weight Gain"], ["lose", "Fat Loss"], ["maintain", "Weight Maintenance"]]) {
      const opt = typeSel.createEl("option", { text: lbl });
      opt.value = val;
    }

    const dietWrap = objGrid.createDiv("fb-field");
    dietWrap.createEl("label", { text: "Target Diet to Auto-Update" });
    const dietSel = dietWrap.createEl("select");
    dietSel.createEl("option", { text: "(None)" }).value = "";
    for (const d of existingDiets) {
      const opt = dietSel.createEl("option", { text: d.stem });
      opt.value = d.stem;
    }

    const startWInp = addInput(objGrid, "Starting Trend Weight (lb)", "number", latestRow.trend_weight_lb || latestRow.scale_weight_lb || "", "118.0");
    startWInp.step = "0.1";
    const targetWInp = addInput(objGrid, "Target Weight (lb)", "number", "", "133.0");
    targetWInp.step = "0.1";
    const rateInp = addInput(objGrid, "Weekly Pace (% body weight / wk)", "number", "0.25", "0.25 (use negative for loss)");
    rateInp.step = "0.05";

    const dayWrap = objGrid.createDiv("fb-field");
    dayWrap.createEl("label", { text: "Weekly Check-In Day" });
    const daySel = dayWrap.createEl("select");
    for (const day of ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]) {
      const opt = daySel.createEl("option", { text: day });
      opt.value = day;
    }

    const objActions = objPane.createDiv("fb-actions");
    objActions.createEl("button", { text: "Cancel", cls: "fb-btn" }).onclick = () => this.close();
    objActions.createEl("button", { text: "Create Objective & Sync", cls: "fb-btn fb-btn-primary" }).onclick = async () => {
      const title = sanitizeFilename(objNameInp.value) || `Objective ${todayIso}`;
      const startW = parseFloat(startWInp.value) || 0;
      const targetW = parseFloat(targetWInp.value) || startW;
      let ratePct = parseFloat(rateInp.value) || 0;
      if (typeSel.value === "lose" && ratePct > 0) ratePct = -ratePct;
      if (typeSel.value === "maintain") ratePct = 0;

      const objPath = `${OBJ_FOLDER}/${title}.md`;
      let objFile = app.vault.getAbstractFileByPath(objPath);
      if (!objFile) {
        objFile = await app.vault.create(objPath, "---\n---\n");
      }
      await app.fileManager.processFrontMatter(objFile, (fm) => {
        fm.type = "diet-objective";
        fm.status = "active";
        fm.objective_type = typeSel.value;
        fm.linked_diet = dietSel.value ? `[[${dietSel.value}]]` : "";
        fm.start_date = todayIso;
        fm.starting_trend_weight_lb = startW;
        fm.current_trend_weight_lb = startW;
        fm.objective_weight_lb = targetW;
        fm.objective_rate_pct_wk = ratePct;
        fm.actual_pace_lb_wk = 0;
        fm.estimated_eta_date = "";
        fm.checkin_day = daySel.value;
        fm.days_until_checkin = 7;
        fm.estimated_expenditure_kcal = parseFloat(latestRow.expenditure_kcal) || 2200;
        fm.target_kcal = parseFloat(latestRow.expenditure_kcal) || 2200;
        fm.target_protein_g = Math.round(startW * 1.0);
        fm.target_fat_g = Math.round(startW * 0.35);
        fm.target_carbs_g = Math.max(0, Math.round((fm.target_kcal - fm.target_protein_g * 4 - fm.target_fat_g * 9) / 4));
      });

      const sFile = app.vault.getAbstractFileByPath(COACH_SETTINGS_PATH);
      if (sFile) {
        await app.fileManager.processFrontMatter(sFile, (sfm) => {
          sfm.active_objective = `[[${title}]]`;
        });
      }

      this.close();
      await syncDietCoach(app);
      new Notice(`🎯 Created active objective "${title}" & synced linked diet macros.`);
    };

    // ========================================================================
    // TAB 4: SYNC / RECALCULATE ONLY
    // ========================================================================
    syncPane.createDiv({
      text: "Recomputes Winsorized EMA Trend Weight, 1D Kalman Adaptive TDEE, and weekly check-in macro targets on your linked diet after manual edits to _biometrics.csv or objectives.",
      cls: "fb-modal-subtitle",
    });
    const syncActions = syncPane.createDiv("fb-actions");
    syncActions.createEl("button", { text: "Cancel", cls: "fb-btn" }).onclick = () => this.close();
    syncActions.createEl("button", { text: "🔄 Sync Now", cls: "fb-btn fb-btn-primary" }).onclick = async () => {
      this.close();
      await syncDietCoach(app);
      new Notice("✅ Trend weight, TDEE & linked diet targets synced.");
    };
  }

  onClose() {
    this.contentEl.empty();
    cleanupSelf();
  }
}

new FoodBaseDietsModal(app).open();
-%>