<%*
// ============================================================================
// Sync MacroFactor.md — Single-File, Single-UI MacroFactor Importer
// Auto-resolves sibling vault CSVs & batch-routes multi-selected device CSVs
// ============================================================================

const { parseCSV } = await import(app.vault.adapter.getResourcePath("_app/_templater_lib/critical.mjs"));
const { initModalShell, createActions } = await import(app.vault.adapter.getResourcePath("_app/_templater_lib/modal.mjs"));
const mfLib = await import(app.vault.adapter.getResourcePath("_app/_templater_lib/macrofactor.mjs"));

function extractHeadersFromText(raw) {
  const firstLine = String(raw || "").replace(/^\uFEFF/, "").split(/\r?\n/)[0] || "";
  return parseCSV(`${firstLine}\n`).headers.map((h) => h.trim().toLowerCase());
}

const STAGES = [
  {
    id: "food_log",
    title: "1. Food Log",
    desc: "Imports your foods with 56 nutrients",
    matchFile: (h, name) =>
      name.includes("food log") ||
      (h.some((c) => c.includes("food name")) && h.some((c) => c.includes("calories")) && h.some((c) => c.includes("serving"))),
    run: (csvText, fileName) => mfLib.syncFoodLog(app, csvText, fileName),
  },
  {
    id: "food_brands",
    title: "2. Food Brands (History)",
    desc: "Attaches brand metadata to existing food notes",
    matchFile: (h, name) =>
      name.includes("history") ||
      (h.some((c) => c.includes("food name")) && !h.some((c) => c === "time")),
    run: (csvText, fileName) => mfLib.syncFoodBrands(app, csvText, fileName),
  },
  {
    id: "diet_program",
    title: "3. Nutrition Program Settings (Diets)",
    desc: "Imports macro targets & calorie goals into a Diet note",
    matchFile: (h, name) =>
      name.includes("program") ||
      name.includes("diet") ||
      (h.some((c) => c.includes("calories")) && h.some((c) => c.includes("protein")) && !h.some((c) => c.includes("food name"))),
    run: (csvText, fileName) => mfLib.syncDiets(app, csvText, fileName),
  },
  {
    id: "biometrics",
    title: "4. Biometrics & Goal Onboarding",
    desc: "Imports scale weight, expenditure, goal pace & body metrics",
    matchFile: (h, name) =>
      name.includes("weight") ||
      name.includes("expenditure") ||
      name.includes("biometric") ||
      h.some((c) => c.includes("weight (") || c.includes("trend weight") || c.includes("expenditure")),
    run: (csvText, fileName) => mfLib.syncBiometrics(app, csvText, fileName),
  },
];

const allVaultCsvs = app.vault.getFiles()
  .filter((f) => f.extension.toLowerCase() === "csv" && !f.path.startsWith("_app"))
  .sort((a, b) => (b.stat?.mtime || 0) - (a.stat?.mtime || 0));

const headerCache = new Map();
async function getVaultCsvHeaders(tfile) {
  if (headerCache.has(tfile.path)) return headerCache.get(tfile.path);
  const raw = await app.vault.cachedRead(tfile);
  const headers = extractHeadersFromText(raw);
  headerCache.set(tfile.path, headers);
  return headers;
}

const resolvedInitial = new Map();
for (const stage of STAGES) {
  for (const f of allVaultCsvs) {
    const headers = await getVaultCsvHeaders(f);
    if (stage.matchFile(headers, f.name.toLowerCase())) {
      resolvedInitial.set(stage.id, f);
      break;
    }
  }
}

const cleanupSelf = () => {
  const selfFile = tp.config.target_file;
  if (selfFile && app.vault.getAbstractFileByPath(selfFile.path)) {
    setTimeout(() => { app.vault.trash(selfFile, true).catch(() => {}); }, 150);
  }
};

const { Modal } = tp.obsidian;

class UnifiedMacroFactorModal extends Modal {
  onOpen() {
    const contentEl = initModalShell(
      this,
      "Sync MacroFactor",
      "Select one or more MacroFactor CSVs — matching steps are automatically detected. Uncheck any step to skip."
    );

    const batchCard = contentEl.createDiv("fb-card");
    const batchRow = batchCard.createDiv("fb-row");
    batchRow.createEl("strong", { text: "📂 Import Multiple CSVs" });
    const batchInput = batchRow.createEl("input", { type: "file" });
    batchInput.accept = ".csv,text/csv";
    batchInput.multiple = true;
    batchInput.style.marginLeft = "auto";

    const rowControls = [];

    const assignUploadedFile = (row, fileObj) => {
      row.uploadedFile = fileObj;
      row.vaultSel.value = "";
      row.toggle.checked = true;
      row.badge.textContent = `Upload: ${fileObj.name}`;
      row.badge.style.color = "var(--interactive-accent)";
    };

    const assignVaultFile = (row, tfile) => {
      row.uploadedFile = null;
      row.vaultSel.value = tfile.path;
      row.toggle.checked = true;
      row.badge.textContent = `Vault: ${tfile.name}`;
      row.badge.style.color = "var(--interactive-accent)";
    };

    const routeFileList = async (fileList) => {
      let matchedCount = 0;
      for (const fileObj of Array.from(fileList || [])) {
        const text = await fileObj.text();
        const headers = extractHeadersFromText(text);
        const lowName = fileObj.name.toLowerCase();
        for (const row of rowControls) {
          if (row.stage.matchFile(headers, lowName)) {
            assignUploadedFile(row, fileObj);
            matchedCount++;
          }
        }
      }
      if (matchedCount > 0) {
        new Notice(`🔍 Auto-matched ${matchedCount} MacroFactor step(s) from selected CSVs.`);
      }
    };

    batchInput.onchange = () => routeFileList(batchInput.files);

    const resolveVaultSiblings = async (pickedPath) => {
      const folderPrefix = pickedPath.includes("/") ? pickedPath.slice(0, pickedPath.lastIndexOf("/") + 1) : "";
      const siblings = allVaultCsvs.filter((f) =>
        folderPrefix ? f.path.startsWith(folderPrefix) : !f.path.includes("/")
      );
      for (const row of rowControls) {
        if (row.vaultSel.value || row.uploadedFile) continue;
        for (const sib of siblings) {
          const headers = await getVaultCsvHeaders(sib);
          if (row.stage.matchFile(headers, sib.name.toLowerCase())) {
            assignVaultFile(row, sib);
            break;
          }
        }
      }
    };

    for (const stage of STAGES) {
      const matched = resolvedInitial.get(stage.id) || null;
      const card = contentEl.createDiv("fb-card");

      const topRow = card.createDiv("fb-row");
      const toggle = topRow.createEl("input", { type: "checkbox" });
      toggle.checked = Boolean(matched);
      toggle.id = `mf-chk-${stage.id}`;

      const lbl = topRow.createEl("label", { text: stage.title });
      lbl.htmlFor = toggle.id;
      lbl.style.fontWeight = "700";
      lbl.style.cursor = "pointer";

      const badge = topRow.createSpan({
        text: matched ? `Auto: ${matched.name}` : "No CSV selected (will skip)",
      });
      badge.style.fontSize = "12px";
      badge.style.color = matched ? "var(--interactive-accent)" : "var(--text-muted)";
      badge.style.marginLeft = "auto";

      card.createDiv({ text: stage.desc, cls: "fb-modal-subtitle" }).style.marginBottom = "8px";

      const grid = card.createDiv("fb-grid-2");
      grid.style.marginBottom = "0";

      const vaultSel = grid.createDiv("fb-field").createEl("select");
      vaultSel.createEl("option", { text: "— Select vault CSV —", value: "" });
      for (const f of allVaultCsvs) {
        const opt = vaultSel.createEl("option", { text: f.path, value: f.path });
        if (matched && f.path === matched.path) opt.selected = true;
      }

      const fileInput = grid.createDiv("fb-field").createEl("input", { type: "file" });
      fileInput.accept = ".csv,text/csv";
      fileInput.multiple = true;

      const row = { stage, toggle, badge, vaultSel, fileInput, uploadedFile: null };

      vaultSel.onchange = async () => {
        if (vaultSel.value) {
          row.uploadedFile = null;
          toggle.checked = true;
          badge.textContent = `Vault: ${vaultSel.value}`;
          badge.style.color = "var(--interactive-accent)";
          await resolveVaultSiblings(vaultSel.value);
        } else {
          toggle.checked = false;
          badge.textContent = "No CSV selected (will skip)";
          badge.style.color = "var(--text-muted)";
        }
      };

      fileInput.onchange = async () => {
        if (!fileInput.files?.length) return;
        if (fileInput.files.length > 1) {
          await routeFileList(fileInput.files);
        } else {
          assignUploadedFile(row, fileInput.files[0]);
        }
      };

      rowControls.push(row);
    }

    createActions(contentEl, {
      onCancel: () => this.close(),
      submitText: "Sync",
      onSubmit: async () => {
        const selected = rowControls.filter((r) => r.toggle.checked);
        if (selected.length === 0) {
          new Notice("⚠️ No sync steps selected.");
          return;
        }
        this.close();

        const results = [];
        for (const row of selected) {
          let csvText = "";
          let fileName = "";

          if (row.uploadedFile) {
            csvText = await row.uploadedFile.text();
            fileName = row.uploadedFile.name;
          } else if (row.vaultSel.value) {
            const tfile = app.vault.getAbstractFileByPath(row.vaultSel.value);
            if (tfile) {
              csvText = await app.vault.read(tfile);
              fileName = tfile.name;
            }
          }

          if (!csvText) {
            results.push(`⏭️ ${row.stage.title}: Skipped (no CSV provided)`);
            continue;
          }

          new Notice(`🔄 Running ${row.stage.title}...`);
          await row.stage.run(csvText, fileName);
          results.push(`✅ ${row.stage.title}: Synced (${fileName})`);
        }

        new Notice(`MacroFactor Sync Complete:\n${results.join("\n")}`, 7000);
      },
    });
  }

  onClose() {
    this.contentEl.empty();
    cleanupSelf();
  }
}

new UnifiedMacroFactorModal(app).open();
-%>