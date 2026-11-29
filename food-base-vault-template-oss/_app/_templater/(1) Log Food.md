<%*
const { initModalShell, makeField, createTabs, createActions } = await import(app.vault.adapter.getResourcePath("_app/_templater_lib/modal.mjs"));

const { deterministicBase36Id, sanitizeFilename, extractLinkStem, csvEscape, parseCSV } = await import(app.vault.adapter.getResourcePath("_app/_templater_lib/critical.mjs"));

// ============================================================================
// Create (1) Food (Manual).md — Native Obsidian Modal UI
// Creates a normalized food note in 1 - food-base/<Title>.md with:
//   - Deterministic Base36 food_id (food_<b36>)
//   - Full 56-nutrient schema (core macros/electrolytes + collapsible full panel)
//   - Ingredient & alternative [[Wiki-Link]] pickers + ban_status
// ============================================================================

const FOOD_FOLDER = "1 - food-base";
if (!app.vault.getAbstractFileByPath(FOOD_FOLDER)) {
  await app.vault.createFolder(FOOD_FOLDER);
}

const existingFoods = app.vault.getMarkdownFiles()
  .filter((f) => f.path.startsWith(`${FOOD_FOLDER}/`))
  .filter((f) => app.metadataCache.getFileCache(f)?.frontmatter?.type === "food")
  .map((f) => f.basename)
  .sort((a, b) => a.localeCompare(b));

const CORE_NUTRIENTS = [
  ["calories_kcal", "Calories (kcal)"],
  ["protein_g", "Protein (g)"],
  ["carbs_g", "Carbs (g)"],
  ["fat_g", "Fat (g)"],
  ["fiber_g", "Fiber (g)"],
  ["sugars_g", "Sugars (g)"],
  ["added_sugars_g", "Added Sugars (g)"],
  ["saturated_fat_g", "Saturated Fat (g)"],
  ["sodium_mg", "Sodium (mg)"],
  ["potassium_mg", "Potassium (mg)"],
  ["magnesium_mg", "Magnesium (mg)"],
  ["calcium_mg", "Calcium (mg)"],
  ["iron_mg", "Iron (mg)"],
  ["vitamin_d_mcg", "Vitamin D (mcg)"],
  ["omega_3_g", "Omega-3 Total (g)"],
  ["cholesterol_mg", "Cholesterol (mg)"],
];

const EXTRA_NUTRIENTS = [
  ["sugar_alcohols_g", "Sugar Alcohols (g)"],
  ["starch_g", "Starch (g)"],
  ["trans_fat_g", "Trans Fat (g)"],
  ["monounsaturated_fat_g", "Monounsaturated Fat (g)"],
  ["polyunsaturated_fat_g", "Polyunsaturated Fat (g)"],
  ["omega_3_ala_g", "Omega-3 ALA (g)"],
  ["omega_3_epa_g", "Omega-3 EPA (g)"],
  ["omega_3_dha_g", "Omega-3 DHA (g)"],
  ["omega_6_g", "Omega-6 (g)"],
  ["phosphorus_mg", "Phosphorus (mg)"],
  ["zinc_mg", "Zinc (mg)"],
  ["copper_mg", "Copper (mg)"],
  ["manganese_mg", "Manganese (mg)"],
  ["selenium_mcg", "Selenium (mcg)"],
  ["vitamin_a_mcg", "Vitamin A (mcg)"],
  ["vitamin_c_mg", "Vitamin C (mg)"],
  ["vitamin_e_mg", "Vitamin E (mg)"],
  ["vitamin_k_mcg", "Vitamin K (mcg)"],
  ["b1_thiamine_mg", "B1 Thiamine (mg)"],
  ["b2_riboflavin_mg", "B2 Riboflavin (mg)"],
  ["b3_niacin_mg", "B3 Niacin (mg)"],
  ["b5_pantothenic_acid_mg", "B5 Pantothenic Acid (mg)"],
  ["b6_pyridoxine_mg", "B6 Pyridoxine (mg)"],
  ["b9_folate_mcg", "B9 Folate (mcg)"],
  ["b12_cobalamin_mcg", "B12 Cobalamin (mcg)"],
  ["choline_mg", "Choline (mg)"],
  ["cysteine_g", "Cysteine (g)"],
  ["histidine_g", "Histidine (g)"],
  ["isoleucine_g", "Isoleucine (g)"],
  ["leucine_g", "Leucine (g)"],
  ["lysine_g", "Lysine (g)"],
  ["methionine_g", "Methionine (g)"],
  ["phenylalanine_g", "Phenylalanine (g)"],
  ["threonine_g", "Threonine (g)"],
  ["tryptophan_g", "Tryptophan (g)"],
  ["tyrosine_g", "Tyrosine (g)"],
  ["valine_g", "Valine (g)"],
  ["water_g", "Water (g)"],
  ["caffeine_mg", "Caffeine (mg)"],
  ["alcohol_g", "Alcohol (g)"],
];

const cleanupSelf = () => {
  const selfFile = tp.config.target_file;
  if (selfFile && app.vault.getAbstractFileByPath(selfFile.path)) {
    setTimeout(() => { app.vault.trash(selfFile, true).catch(() => {}); }, 150);
  }
};

const { Modal } = tp.obsidian;
const PHOTO_FOLDER = `${FOOD_FOLDER}/photos`;

class CreateFoodModal extends Modal {
  constructor(app) {
    super(app);
    this.nutrientInputs = new Map();
    this.selectedIngredients = new Set();
    this.selectedAlternatives = new Set();
    this.containerFile = null;
    this.factsFile = null;
  }

  onOpen() {
    const contentEl = initModalShell(this, "Log Food");


        // 1. Container & Nutrition Facts Photos (Top of Modal)
    const photoGrid = contentEl.createDiv("fb-grid-2");
    const containerInp = makeField(photoGrid, "📦 Photo of Container (optional)").createEl("input");
    containerInp.type = "file"; containerInp.accept = "image/*";
    containerInp.onchange = () => { this.containerFile = containerInp.files?.at(0) || null; };

    const factsInp = makeField(photoGrid, "🏷️ Photo of Nutrition Facts (optional)").createEl("input");
    factsInp.type = "file"; factsInp.accept = "image/*";
    factsInp.onchange = () => { this.factsFile = factsInp.files?.at(0) || null; };

    // 2. Identity & Classification
    const idGrid = contentEl.createDiv("fb-grid-2");
    const nameInp = makeField(idGrid, "Food Name *").createEl("input");
    nameInp.placeholder = "e.g., Organic Whey Isolate";
    const brandInp = makeField(idGrid, "Brand (optional)").createEl("input");
    brandInp.placeholder = "e.g., Naked Nutrition";

    const unitInp = makeField(idGrid, "Serving Unit (g, ml, scoop, capsule)").createEl("input");
    unitInp.value = "g";
    const qtyInp = makeField(idGrid, "Serving Qty (normalized to 1x)").createEl("input");
    qtyInp.type = "number"; qtyInp.step = "any"; qtyInp.value = "1";

    const banSel = makeField(idGrid, "Ban Status").createEl("select");
    for (const st of ["allowed", "unreviewed", "banned", "override"]) {
      const opt = banSel.createEl("option", { text: st });
      opt.value = st;
    }

    const barcodeInp = makeField(idGrid, "Barcode / UPC (optional)").createEl("input");

    // 3. Ingredients & Alternatives Picker
    if (existingFoods.length > 0) {
      const linkGrid = contentEl.createDiv("fb-grid-2");

      const ingWrap = makeField(linkGrid, "Contains Ingredients (propagates bans)");
      const ingRow = ingWrap.createDiv();
      ingRow.style.display = "flex"; ingRow.style.gap = "6px";
      const ingSel = ingRow.createEl("select");
      ingSel.createEl("option", { text: "Select ingredient..." }).value = "";
      for (const stem of existingFoods) ingSel.createEl("option", { text: stem }).value = stem;
      const ingAdd = ingRow.createEl("button", { text: "+", cls: "fb-btn" });
      const ingChips = ingWrap.createDiv("fb-chips");
      const renderIngChips = () => {
        ingChips.empty();
        for (const s of this.selectedIngredients) {
          const c = ingChips.createEl("span", { text: `[[${s}]] ✕`, cls: "fb-chip" });
          c.onclick = () => { this.selectedIngredients.delete(s); renderIngChips(); };
        }
      };
      ingAdd.onclick = () => {
        if (ingSel.value) { this.selectedIngredients.add(ingSel.value); renderIngChips(); }
      };

      const altWrap = makeField(linkGrid, "Substitutes / Alternatives");
      const altRow = altWrap.createDiv();
      altRow.style.display = "flex"; altRow.style.gap = "6px";
      const altSel = altRow.createEl("select");
      altSel.createEl("option", { text: "Select substitute..." }).value = "";
      for (const stem of existingFoods) altSel.createEl("option", { text: stem }).value = stem;
      const altAdd = altRow.createEl("button", { text: "+", cls: "fb-btn" });
      const altChips = altWrap.createDiv("fb-chips");
      const renderAltChips = () => {
        altChips.empty();
        for (const s of this.selectedAlternatives) {
          const c = altChips.createEl("span", { text: `[[${s}]] ✕`, cls: "fb-chip" });
          c.onclick = () => { this.selectedAlternatives.delete(s); renderAltChips(); };
        }
      };
      altAdd.onclick = () => {
        if (altSel.value) { this.selectedAlternatives.add(altSel.value); renderAltChips(); }
      };
    }

    // 4. Core Macros & Electrolytes (Per 1 Serving)
    contentEl.createDiv({ text: "Core Macros & Electrolytes (per 1 serving)", cls: "fb-section-title" });
    const coreGrid = contentEl.createDiv("fb-grid-4");
    for (const [key, label] of CORE_NUTRIENTS) {
      const inp = makeField(coreGrid, label).createEl("input");
      inp.type = "number"; inp.step = "any"; inp.placeholder = "0";
      this.nutrientInputs.set(key, inp);
    }

    // 5. Collapsible All 56 Nutrients Drawer
    const details = contentEl.createEl("details");
    const summary = details.createEl("summary", { text: "All Remaining Vitamins, Minerals, Fatty Acids & Amino Acids (40 fields)" });
    summary.style.cursor = "pointer";
    summary.style.fontWeight = "600";
    summary.style.fontSize = "12px";
    summary.style.margin = "8px 0";

    const extraGrid = details.createDiv("fb-grid-4");
    for (const [key, label] of EXTRA_NUTRIENTS) {
      const inp = makeField(extraGrid, label).createEl("input");
      inp.type = "number"; inp.step = "any"; inp.placeholder = "0";
      this.nutrientInputs.set(key, inp);
    }

    // 6. Save / Cancel Actions
    const actions = contentEl.createDiv("fb-actions");
    actions.createEl("button", { text: "Cancel", cls: "fb-btn" }).onclick = () => this.close();
    const saveBtn = actions.createEl("button", { text: "Create Food Note", cls: "fb-btn fb-btn-primary" });

    saveBtn.onclick = async () => {
      const rawName = nameInp.value.trim();
      const unit = unitInp.value.trim() || "serving";
      if (!rawName) {
        new Notice("❌ Food Name is required.");
        return;
      }

      const cleanStem = sanitizeFilename(`${rawName} (${unit})`);
      const notePath = `${FOOD_FOLDER}/${cleanStem}.md`;
      if (app.vault.getAbstractFileByPath(notePath)) {
        new Notice(`⚠️ "${cleanStem}.md" already exists in ${FOOD_FOLDER}/.`);
        return;
      }

      const foodId = await deterministicBase36Id("food", cleanStem);
      let containerLink = "";
      let factsLink = "";

      if (this.containerFile || this.factsFile) {
        if (!app.vault.getAbstractFileByPath(PHOTO_FOLDER)) {
          await app.vault.createFolder(PHOTO_FOLDER);
        }
        if (this.containerFile) {
          const ext = (this.containerFile.name.split(".").pop() || "jpg").toLowerCase();
          const imgName = `${cleanStem} - container (${foodId}).${ext}`;
          const imgPath = `${PHOTO_FOLDER}/${imgName}`;
          const buf = await this.containerFile.arrayBuffer();
          const existingImg = app.vault.getAbstractFileByPath(imgPath);
          if (existingImg) await app.vault.modifyBinary(existingImg, buf);
          else await app.vault.createBinary(imgPath, buf);
          containerLink = `[[${imgName}]]`;
        }
        if (this.factsFile) {
          const ext = (this.factsFile.name.split(".").pop() || "jpg").toLowerCase();
          const imgName = `${cleanStem} - nutrition facts (${foodId}).${ext}`;
          const imgPath = `${PHOTO_FOLDER}/${imgName}`;
          const buf = await this.factsFile.arrayBuffer();
          const existingImg = app.vault.getAbstractFileByPath(imgPath);
          if (existingImg) await app.vault.modifyBinary(existingImg, buf);
          else await app.vault.createBinary(imgPath, buf);
          factsLink = `[[${imgName}]]`;
        }
      }

      const bodySections = [];
      if (containerLink) bodySections.push(`## Container\n!${containerLink}`);
      if (factsLink) bodySections.push(`## Nutrition Facts\n!${factsLink}`);
      const initialContent = `---\n---\n${bodySections.length > 0 ? `\n${bodySections.join("\n\n")}\n` : ""}`;

      const created = await app.vault.create(notePath, initialContent);

      await app.fileManager.processFrontMatter(created, (fm) => {
        fm.type = "food";
        fm.source = "manual";
        fm.food_id = foodId;
        fm.title = cleanStem;
        fm.food_name = rawName;
        fm.brand = brandInp.value.trim();
        fm.barcode = barcodeInp.value.trim();
        fm.container_photo = containerLink;
        fm.nutrition_facts_photo = factsLink;
        fm.serving_size = unit;
        fm.serving_unit = unit;

        fm.serving_qty = parseFloat(qtyInp.value) || 1;
        fm.version_status = "latest";
        fm.ban_status = banSel.value;
        fm.ingredients = [...this.selectedIngredients].map((s) => `[[${s}]]`);
        fm.alternatives = [...this.selectedAlternatives].map((s) => `[[${s}]]`);

        for (const [key, inp] of this.nutrientInputs.entries()) {
          const val = parseFloat(inp.value);
          fm[key] = Number.isFinite(val) ? val : 0;
        }
      });

      new Notice(`✅ Created food: ${cleanStem} (${foodId})`);
      this.close();
    };
  }

  onClose() {
    this.contentEl.empty();
    cleanupSelf();
  }
}

new CreateFoodModal(app).open();
-%>
