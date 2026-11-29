<%*
const { initModalShell } = await import(app.vault.adapter.getResourcePath("_app/_templater_lib/modal.mjs"));

const TEMPLATER_ROOT = "_app/_templater";

const SECTIONS = [
  {
    heading: "Features",
    items: [
      {
        title: "🥗 (1) Food Base",
        desc: "Log or create food notes.",
        path: `${TEMPLATER_ROOT}/(1) Log Food.md`,
      },
      {
        title: "📋 (2) Food Base Diets",
        desc: "Log biometrics, manage diets, and your weight objective.",
        path: `${TEMPLATER_ROOT}/(2) Food Base Diets.md`,
      },
    ],
  },
  {
    heading: "Sync",
    items: [
      {
        title: "📥 Sync MacroFactor",
        desc: "Unified batch importer for Food Log, Brands, Diets, and Biometric CSV data.",
        path: `${TEMPLATER_ROOT}/(csv) Sync Macrofactor.md`,
      },
      {
        title: "🔄 Sync All",
        desc: "Update active modules after manual .base or CSV edits",
        path: `${TEMPLATER_ROOT}/__INLINE_SYNC_ALL__`,
      },
    ],
  },
];

const cleanupSelf = () => {
  const selfFile = tp.config.target_file;
  if (selfFile && app.vault.getAbstractFileByPath(selfFile.path)) {
    setTimeout(() => { app.vault.trash(selfFile, true).catch(() => {}); }, 150);
  }
};

async function runInlineSyncAll() {
  new Notice("🔄 Syncing all active Food Base modules...");
  const ran = [];

  const optionalModules = [
    ["_app/_templater_lib/food-base.mjs", "syncFoodBase", "Food Base"],
    ["_app/_templater_lib/food-base-diets-coach.mjs", "syncDietCoach", "Diet Coach"],
  ];

  for (const [relPath, fnName, label] of optionalModules) {
    if (!app.vault.getAbstractFileByPath(relPath)) continue;
    const mod = await import(app.vault.adapter.getResourcePath(relPath));
    if (typeof mod[fnName] === "function") {
      await mod[fnName](app);
      ran.push(label);
    }
  }

  new Notice(`✅ Synced: ${ran.join(" → ") || "All modules up to date"}`, 5000);
}

const { Modal } = tp.obsidian;

class FoodBaseHubModal extends Modal {
  onOpen() {
    const contentEl = initModalShell(
      this,
      "Food Base",
      "Your personal food base in Obsidian."
    );

    const templaterPlugin = app.plugins?.plugins?.["templater-obsidian"];

    for (const sec of SECTIONS) {
      contentEl.createDiv({ text: sec.heading, cls: "fb-section-title" });
      const grid = contentEl.createDiv("fb-grid-2");

      for (const item of sec.items) {
        const card = grid.createDiv("fb-card");
        card.style.cursor = "pointer";
        card.style.marginBottom = "0";
        card.style.transition = "border-color 0.15s ease, transform 0.1s ease";

        const titleEl = card.createDiv({ text: item.title });
        titleEl.style.fontWeight = "700";
        titleEl.style.fontSize = "14px";
        titleEl.style.marginBottom = "4px";

        const descEl = card.createDiv({ text: item.desc, cls: "fb-modal-subtitle" });
        descEl.style.marginBottom = "0";

        card.onclick = async () => {
          this.close();

          if (item.path.endsWith("__INLINE_SYNC_ALL__")) {
            await runInlineSyncAll();
            return;
          }

          const targetTpl = app.vault.getAbstractFileByPath(item.path);
          if (!targetTpl) {
            new Notice(`⚠️ Template not found: ${item.path}`);
            return;
          }

          if (!templaterPlugin?.templater?.create_new_note_from_template) {
            new Notice("❌ Templater plugin API not ready.");
            return;
          }

          await templaterPlugin.templater.create_new_note_from_template(
            targetTpl,
            app.vault.getRoot(),
            undefined,
            false
          );
        };
      }
    }
  }

  onClose() {
    this.contentEl.empty();
    cleanupSelf();
  }
}

new FoodBaseHubModal(app).open();
-%>