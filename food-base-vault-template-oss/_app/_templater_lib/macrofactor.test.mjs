import test from "node:test";
import assert from "node:assert/strict";
import * as mfLib from "./macrofactor.mjs";

function parseSimpleYaml(mdText) {
  const m = String(mdText || "").match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return {};
  const fm = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (kv) fm[kv[1]] = kv[2].replace(/^["']|["']$/g, "");
  }
  return fm;
}

function createMockVault(initialFiles = {}) {
  const store = new Map(Object.entries(initialFiles));

  const makeTFile = (path) => ({
    path,
    name: path.split("/").pop(),
    basename: path.split("/").pop().replace(/\.[^.]+$/, ""),
    extension: path.includes(".") ? path.split(".").pop() : "",
    stat: { mtime: Date.now() },
  });

  return {
    store,
    app: {
      vault: {
        getAbstractFileByPath: (p) => {
          if (store.has(p)) return makeTFile(p);
          const prefix = p.endsWith("/") ? p : `${p}/`;
          const children = Array.from(store.keys())
            .filter((k) => k.startsWith(prefix))
            .map(makeTFile);
          if (
            children.length > 0 ||
            ["1 - food-base", "2 - food-base-diets", "2 - food-base-diets-coach"].includes(p)
          ) {
            return { path: p, name: p.split("/").pop(), children };
          }
          return null;
        },
        getFiles: () => Array.from(store.keys()).map(makeTFile),
        getMarkdownFiles: () =>
          Array.from(store.keys()).filter((p) => p.endsWith(".md")).map(makeTFile),
        read: async (f) => store.get(typeof f === "string" ? f : f.path) ?? "",
        cachedRead: async (f) => store.get(typeof f === "string" ? f : f.path) ?? "",
        create: async (p, content) => {
          store.set(p, content);
          return makeTFile(p);
        },
        modify: async (f, content) => {
          const p = typeof f === "string" ? f : f.path;
          store.set(p, content);
        },
        createFolder: async () => {},
        delete: async (f) => store.delete(typeof f === "string" ? f : f.path),
        trash: async (f) => store.delete(typeof f === "string" ? f : f.path),
      },
      metadataCache: {
        getFileCache: (f) => {
          const p = typeof f === "string" ? f : f.path;
          const raw = store.get(p);
          return raw ? { frontmatter: parseSimpleYaml(raw) } : null;
        },
      },
      fileManager: {
        move: async (f, newPath) => {
          const oldPath = typeof f === "string" ? f : f.path;
          if (store.has(oldPath)) {
            store.set(newPath, store.get(oldPath));
            store.delete(oldPath);
          }
        },
        renameFile: async (f, newPath) => {
          const oldPath = typeof f === "string" ? f : f.path;
          if (store.has(oldPath)) {
            store.set(newPath, store.get(oldPath));
            store.delete(oldPath);
          }
        },
        processFrontMatter: async (f, fn) => {
          const p = typeof f === "string" ? f : f.path;
          const raw = store.get(p) ?? "---\n---\n";
          const fm = parseSimpleYaml(raw);
          fn(fm);
          const yamlLines = Object.entries(fm).map(([k, v]) => `${k}: ${JSON.stringify(v)}`);
          store.set(p, `---\n${yamlLines.join("\n")}\n---\n`);
        },
      },
    },
  };
}

globalThis.Notice = class Notice {
  constructor() {}
};

test("macrofactor.mjs exports all 4 consolidated sync handlers", () => {
  assert.equal(typeof mfLib.syncFoodLog, "function");
  assert.equal(typeof mfLib.syncFoodBrands, "function");
  assert.equal(typeof mfLib.syncDiets, "function");
  assert.equal(typeof mfLib.syncBiometrics, "function");
});

test("syncFoodLog creates normalized food notes from MacroFactor Food Log CSV", async () => {
  const { app, store } = createMockVault();
  const sampleCsv = [
    "Date,Time,Food Name,Serving Size,Serving Qty,Serving Unit,Serving Weight (g),Calories (kcal),Protein (g),Carbs (g),Fat (g)",
    "2026-11-28,08:00,Whole Milk,1 cup,1,cup,244,149,7.7,11.7,7.9",
  ].join("\n");

  await mfLib.syncFoodLog(app, sampleCsv, "MacroFactor-Food-Log.csv");

  const createdFoods = Array.from(store.keys()).filter(
    (p) => p.startsWith("1 - food-base/") && p.endsWith(".md")
  );
  assert.ok(createdFoods.length >= 1, "Expected at least one food note in 1 - food-base/");
});

test("syncFoodBrands attaches brand metadata to matching food notes", async () => {
  const { app, store } = createMockVault({
    "1 - food-base/Greek Yogurt (g).md":
      '---\ntype: food\ntitle: "Greek Yogurt (g)"\nfood_name: "Greek Yogurt"\nbrand: ""\nserving_unit: "g"\nserving_size: "g"\ncalories_kcal: 0.9\n---\n',
  });
  const historyCsv = [
    "Date,Food Name,Serving Size,Serving Qty,Serving Unit,Serving Weight (g),Calories (kcal),Protein (g),Carbs (g),Fat (g)",
    "2026-11-28,Greek Yogurt By Fage,100 g,100,g,100,90,9,3,5",
  ].join("\n");

  await mfLib.syncFoodBrands(app, historyCsv, "MacroFactor-History.csv");

  const allNoteContents = Array.from(store.entries())
    .filter(([k]) => k.startsWith("1 - food-base/"))
    .map(([k, v]) => `${k}\n${v}`)
    .join("\n");
  assert.match(allNoteContents, /Fage/);
});

test("syncBiometrics appends scale weight rows to _biometrics.csv", async () => {
  const { app, store } = createMockVault({
    "2 - food-base-diets-coach/_biometrics.csv":
      "date,scale_weight_lb,trend_weight_lb,expenditure_kcal,intake_kcal,body_fat_pct,waist_in,fasting,partial_logging,photos,notes\n",
  });
  const bioCsv = [
    "Date,Weight (lb),Trend Weight (lb),Expenditure (kcal)",
    "2026-11-28,152.4,152.1,2450",
  ].join("\n");

  await mfLib.syncBiometrics(app, bioCsv, "MacroFactor-Biometrics.csv");

  const csvOut = store.get("2 - food-base-diets-coach/_biometrics.csv");
  assert.match(csvOut, /2026-11-28/);
  assert.match(csvOut, /152\.4/);
});
