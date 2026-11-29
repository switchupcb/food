import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const __dirname = dirname(fileURLToPath(import.meta.url));
const TEMPLATER_DIR = resolve(__dirname, "../_templater");

function walkMd(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walkMd(full));
    else if (full.endsWith(".md")) out.push(full);
  }
  return out;
}

test("all Templater JS blocks compile without syntax errors", () => {
  const files = walkMd(TEMPLATER_DIR);
  assert.ok(files.length > 0, "Expected at least one template file");

  for (const file of files) {
    const raw = readFileSync(file, "utf8");
    const match = raw.match(/<%\*([\s\S]*?)-?%>/);
    if (!match) continue;
    assert.doesNotThrow(
      () => new AsyncFunction("tp", "app", "Notice", match.at(1)),
      `Syntax error in ${file}`
    );
  }
});
