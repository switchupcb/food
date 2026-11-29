export function initModalShell(modal, title, subtitle = "") {
  if (modal.modalEl?.addClass) modal.modalEl.addClass("fb-modal-shell");
  const { contentEl } = modal;
  contentEl.empty();
  contentEl.addClass("fb-modal-root");
  contentEl.createEl("h2", { text: title, cls: "fb-modal-title" });
  if (subtitle) {
    contentEl.createDiv({ text: subtitle, cls: "fb-modal-subtitle" });
  }
  return contentEl;
}

export function makeField(parent, label, full = false) {
  const wrap = parent.createDiv(`fb-field${full ? " full" : ""}`);
  wrap.createEl("label", { text: label });
  return wrap;
}

export function createTabs(parent, tabDefs) {
  const bar = parent.createDiv("fb-tabs");
  const panes = {};
  const buttons = {};

  const activate = (activeId) => {
    for (const def of tabDefs) {
      const isMatch = def.id === activeId;
      panes[def.id].style.display = isMatch ? "block" : "none";
      if (buttons[def.id].classList) {
        buttons[def.id].classList.toggle("active", isMatch);
      }
    }
  };

  for (const def of tabDefs) {
    const btn = bar.createEl("button", { text: def.label, cls: "fb-tab" });
    btn.type = "button";
    buttons[def.id] = btn;
    panes[def.id] = parent.createDiv();
    panes[def.id].style.display = "none";
    btn.onclick = () => activate(def.id);
  }

  if (tabDefs.length > 0) activate(tabDefs.at(0).id);
  return { bar, panes, buttons, activate };
}

export function createActions(parent, { onCancel, submitText, onSubmit }) {
  const row = parent.createDiv("fb-actions");
  const cancelBtn = row.createEl("button", { text: "Cancel", cls: "fb-btn" });
  cancelBtn.type = "button";
  cancelBtn.onclick = onCancel;

  const submitBtn = row.createEl("button", { text: submitText, cls: "fb-btn fb-btn-primary" });
  submitBtn.type = "button";
  submitBtn.onclick = onSubmit;
  return { row, cancelBtn, submitBtn };
}
