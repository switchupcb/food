import test from "node:test";
import assert from "node:assert/strict";
import {
  deterministicBase36Id,
  sanitizeFilename,
  extractLinkStem,
  csvEscape,
  parseCSV,
} from "./critical.mjs";

test("deterministicBase36Id is stable and case-insensitive", async () => {
  const id = await deterministicBase36Id("food", "Whole Milk (ml)");
  assert.match(id, /^food_[0-9a-z]{8}$/);
  assert.equal(id, await deterministicBase36Id("food", "  whole milk (ml)  "));
});

test("sanitizeFilename strips illegal path characters", () => {
  assert.equal(sanitizeFilename('Chicken:  Breast/Thigh? "Raw"'), "Chicken BreastThigh Raw");
});

test("extractLinkStem parses wiki-links and aliases", () => {
  assert.equal(extractLinkStem("[[Whole Milk (ml)|Milk]]"), "Whole Milk (ml)");
  assert.equal(extractLinkStem("Plain Text"), "Plain Text");
});

test("parseCSV and csvEscape round-trip quoted commas and quotes", () => {
  const escaped = csvEscape('Chicken, "Roast"');
  const { headers, records } = parseCSV(`Food Name,Calories (kcal)\n${escaped},165\n`);
  assert.deepEqual(headers, ["Food Name", "Calories (kcal)"]);
  assert.equal(records.at(0)["Food Name"], 'Chicken, "Roast"');
});
