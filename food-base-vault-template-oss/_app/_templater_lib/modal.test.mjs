import test from "node:test";
import assert from "node:assert/strict";
import { initModalShell, makeField, createTabs, createActions } from "./modal.mjs";

function createMockEl(tag = "div", opts = {}) {
  const classes = new Set((opts.cls || "").split(/\s+/).filter(Boolean));
  const el = {
    tagName: tag.toUpperCase(),
    textContent: opts.text || "",
    children: [],
    style: {},
    classList: {
      add: (...c) => c.forEach((x) => classes.add(x)),
      toggle: (c, force) => (force ? classes.add(c) : classes.delete(c)),
      contains: (c) => classes.has(c),
    },
    addClass(cls) {
      cls.split(/\s+/).filter(Boolean).forEach((c) => classes.add(c));
    },
    empty() {
      el.children = [];
    },
    createEl(childTag, childOpts = {}) {
      const child = createMockEl(childTag, childOpts);
      el.children.push(child);
      return child;
    },
    createDiv(childOpts = {}) {
      const normalized = typeof childOpts === "string" ? { cls: childOpts } : childOpts;
      return el.createEl("div", normalized);
    },
  };
  return el;
}

test("initModalShell attaches fb-modal-shell and fb-modal-root classes", () => {
  const modal = { modalEl: createMockEl("div"), contentEl: createMockEl("div") };
  initModalShell(modal, "Food Diet Coach", "Subtitle");
  assert.ok(modal.modalEl.classList.contains("fb-modal-shell"));
  assert.ok(modal.contentEl.classList.contains("fb-modal-root"));
  assert.equal(modal.contentEl.children.at(0).textContent, "Food Diet Coach");
});

test("createTabs switches visible pane and active tab class on click", () => {
  const root = createMockEl("div");
  const { panes, buttons } = createTabs(root, [
    { id: "bio", label: "Biometrics" },
    { id: "obj", label: "Objective" },
  ]);

  assert.equal(panes.bio.style.display, "block");
  assert.equal(panes.obj.style.display, "none");
  assert.ok(buttons.bio.classList.contains("active"));

  buttons.obj.onclick();
  assert.equal(panes.bio.style.display, "none");
  assert.equal(panes.obj.style.display, "block");
  assert.ok(buttons.obj.classList.contains("active"));
  assert.ok(!buttons.bio.classList.contains("active"));
});

test("makeField and createActions wire labels and submit handlers", () => {
  const root = createMockEl("div");
  const field = makeField(root, "Scale Weight (lb)", true);
  assert.ok(field.classList.contains("fb-field"));
  assert.ok(field.classList.contains("full"));

  let submitted = false;
  const { submitBtn } = createActions(root, {
    onCancel: () => {},
    submitText: "Save",
    onSubmit: () => { submitted = true; },
  });
  submitBtn.onclick();
  assert.equal(submitted, true);
});
