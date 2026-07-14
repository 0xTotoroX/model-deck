# Flat Preset Rail Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace every preset's visible action column with one flat label that applies on click, reorders on drag, previews on hover, and opens Rename/Delete from the context menu.

**Architecture:** Keep the existing single-file userscript, store, intent controller, and official UI adapter unchanged. Narrow the change to preset rendering, delegated preset events, owned overlay focus, and rail CSS; reuse the existing action menu and preview lifecycles instead of adding another state system.

**Tech Stack:** Vanilla JavaScript, jsdom, Node.js `node:test`, esbuild, Codex++ userscript injection.

---

## Constraints

- Work from the current dirty baseline; its model capability and preset-application changes already pass 53 tests and must not be reverted.
- Do not modify `localStorage` schema, model matrix logic, official menu probing, Fast behavior, or the `model/list` bridge.
- Follow `docs/superpowers/specs/2026-07-14-preset-rail-design.md` exactly.
- Run every new test against the old implementation first and record the expected failure before editing `src/index.js`.
- Maintainer live verification uses the local Codex++ userscript Runbook outside this repository; public installation follows README.md.

### Task 1: Lock The New Interaction Contract With Failing Tests

**Files:**
- Modify: `tests/vertical-slice.test.mjs`

- [x] **Step 1: Add a compact preset-store helper**

Add a test-only helper that writes valid preset records without repeating the full storage object:

```js
function seedPresets(windowRef, presets) {
  windowRef.localStorage.setItem("codexpp.quickModelPresets.v1", JSON.stringify({
    schemaVersion: 1,
    revision: 1,
    nextSequence: presets.length + 1,
    presets: presets.map((preset, index) => ({
      id: preset.id || `preset-${index + 1}`,
      name: preset.name || String(index + 1),
      modelKey: preset.modelKey || "gpt-5.6-sol",
      modelLabel: preset.modelLabel || "5.6 Sol",
      reasoningKey: preset.reasoningKey || "ultra",
      reasoningLabel: preset.reasoningLabel || "Ultra",
      fastEnabled: Boolean(preset.fastEnabled),
      createdAt: index + 1,
      updatedAt: index + 1,
    })),
  }));
}
```

- [x] **Step 2: Replace the obsolete two-column CSS test**

Replace `preset actions use a separate layout column instead of covering the apply target` with assertions that require one button, no `.qmp-more`, transparent flat styling, a 2px active underline, `36px`/`112px` bounds, a `2px` rail gap, and the pinned add-button divider.

```js
test("preset rail uses flat single-target labels and a pinned save divider", async () => {
  const windowRef = installDom();
  seedPresets(windowRef, [{ name: "胜大超市" }]);
  await executeEntry();

  const preset = windowRef.document.querySelector(".qmp-preset");
  const apply = preset.querySelector(".qmp-preset-apply");
  const css = windowRef.document.querySelector("#codexpp-qmp-style").textContent;

  assert.equal(preset.querySelectorAll("button").length, 1);
  assert.equal(windowRef.document.querySelector(".qmp-more"), null);
  assert.equal(apply.textContent, "胜大超市");
  assert.equal(apply.hasAttribute("title"), false);
  assert.equal(apply.getAttribute("aria-haspopup"), "menu");
  assert.match(css, /\.qmp-presets\{[^}]*gap:2px/);
  assert.match(css, /\.qmp-preset\{[^}]*min-width:36px;[^}]*max-width:112px/);
  assert.match(css, /\.qmp-preset-apply\{[^}]*background:transparent/);
  assert.match(css, /\.qmp-preset-apply::after\{[^}]*height:2px/);
  assert.match(css, /\.qmp-preset\.is-active \.qmp-preset-apply::after/);
  assert.match(css, /\.qmp-add::before\{/);
  assert.doesNotMatch(css, /\.qmp-more/);
});
```

- [x] **Step 3: Add right-click and Control-click tests**

Seed one valid Ultra preset, open/resync the panel, dispatch `contextmenu`, and assert it is cancelled, one owned action menu exists, and `pendingTarget` remains null. Then dispatch a Control-modified pointer/click sequence and assert no pointer capture, no pending application, and still only one menu.

```js
test("right-click and Control-click open one preset menu without applying or dragging", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef);
  seedPresets(windowRef, [{}]);
  await executeEntry();
  sendModelList(windowRef, "models-1", [officialModel]);
  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();

  const apply = windowRef.document.querySelector(".qmp-preset-apply");
  let captures = 0;
  apply.setPointerCapture = () => { captures += 1; };
  const rightClick = new windowRef.MouseEvent("contextmenu", {
    bubbles: true, cancelable: true, button: 2, clientX: 40, clientY: 20,
  });
  assert.equal(apply.dispatchEvent(rightClick), false);
  assert.equal(windowRef.document.querySelectorAll("[data-codexpp-qmp-actions]").length, 1);
  assert.equal(windowRef[API_KEY].getState().pendingTarget, null);

  apply.dispatchEvent(new windowRef.PointerEvent("pointerdown", {
    bubbles: true, button: 0, buttons: 1, ctrlKey: true, pointerId: 4,
  }));
  apply.dispatchEvent(new windowRef.MouseEvent("click", {
    bubbles: true, cancelable: true, button: 0, ctrlKey: true,
  }));
  apply.dispatchEvent(new windowRef.MouseEvent("contextmenu", {
    bubbles: true, cancelable: true, button: 0, ctrlKey: true,
  }));
  assert.equal(captures, 0);
  assert.equal(windowRef[API_KEY].getState().pendingTarget, null);
  assert.equal(windowRef.document.querySelectorAll("[data-codexpp-qmp-actions]").length, 1);
});
```

- [x] **Step 4: Add keyboard, preview, and delete-focus tests**

Require `ContextMenu` and `Shift+F10` to focus Rename; require arrows/Home/End to move between the two menu items; require Escape to close and restore the preset focus. Require the custom preview to own `role=tooltip`/`aria-describedby`, and opening the menu to remove both. Delete the first of two presets and require focus on the surviving right neighbor.

```js
test("keyboard context menu moves focus and Escape restores the preset", async () => {
  const windowRef = installDom();
  seedPresets(windowRef, [{}]);
  await executeEntry();
  const apply = windowRef.document.querySelector(".qmp-preset-apply");
  apply.focus();

  apply.dispatchEvent(new windowRef.KeyboardEvent("keydown", {
    key: "ContextMenu", bubbles: true, cancelable: true,
  }));
  let menu = windowRef.document.querySelector("[data-codexpp-qmp-actions]");
  let items = [...menu.querySelectorAll('[role="menuitem"]')];
  assert.equal(windowRef.document.activeElement, items[0]);
  items[0].dispatchEvent(new windowRef.KeyboardEvent("keydown", {
    key: "End", bubbles: true, cancelable: true,
  }));
  assert.equal(windowRef.document.activeElement, items[1]);
  items[1].dispatchEvent(new windowRef.KeyboardEvent("keydown", {
    key: "Home", bubbles: true, cancelable: true,
  }));
  assert.equal(windowRef.document.activeElement, items[0]);
  items[0].dispatchEvent(new windowRef.KeyboardEvent("keydown", {
    key: "ArrowDown", bubbles: true, cancelable: true,
  }));
  assert.equal(windowRef.document.activeElement, items[1]);
  items[1].dispatchEvent(new windowRef.KeyboardEvent("keydown", {
    key: "Escape", bubbles: true, cancelable: true,
  }));
  assert.equal(windowRef.document.querySelector("[data-codexpp-qmp-actions]"), null);
  assert.equal(windowRef.document.activeElement, apply);

  apply.dispatchEvent(new windowRef.KeyboardEvent("keydown", {
    key: "F10", shiftKey: true, bubbles: true, cancelable: true,
  }));
  menu = windowRef.document.querySelector("[data-codexpp-qmp-actions]");
  items = [...menu.querySelectorAll('[role="menuitem"]')];
  assert.equal(windowRef.document.activeElement, items[0]);
});

test("preview and context menu are mutually exclusive and expose tooltip ARIA", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef);
  seedPresets(windowRef, [{ name: "胜大超市" }]);
  await executeEntry();
  sendModelList(windowRef, "models-1", [officialModel]);
  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();

  const apply = windowRef.document.querySelector(".qmp-preset-apply");
  apply.dispatchEvent(new windowRef.PointerEvent("pointerover", {
    bubbles: true, relatedTarget: null,
  }));
  await new Promise((resolve) => windowRef.setTimeout(resolve, 140));
  const preview = windowRef.document.querySelector("[data-codexpp-qmp-preview]");
  assert.equal(preview.getAttribute("role"), "tooltip");
  assert.equal(preview.textContent.includes("胜大超市"), true);
  assert.equal(apply.getAttribute("aria-describedby"), preview.id);

  apply.dispatchEvent(new windowRef.MouseEvent("contextmenu", {
    bubbles: true, cancelable: true, button: 2,
  }));
  assert.equal(windowRef.document.querySelector("[data-codexpp-qmp-preview]"), null);
  assert.equal(apply.hasAttribute("aria-describedby"), false);
  assert.notEqual(windowRef.document.querySelector("[data-codexpp-qmp-actions]"), null);
});

test("context menu renames invalid presets and delete focuses the right neighbor", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef);
  seedPresets(windowRef, [
    { id: "missing", name: "旧名", modelKey: "missing-model" },
    { id: "next", name: "2" },
  ]);
  await executeEntry();
  sendModelList(windowRef, "models-1", [officialModel]);
  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();

  let first = windowRef.document.querySelector('[data-preset-id="missing"] .qmp-preset-apply');
  assert.equal(first.getAttribute("aria-disabled"), "true");
  first.dispatchEvent(new windowRef.MouseEvent("contextmenu", {
    bubbles: true, cancelable: true, button: 2,
  }));
  windowRef.document.querySelector('[data-menu-action="rename"]').click();
  const input = windowRef.document.querySelector(".qmp-rename");
  input.value = "  工作  ";
  input.dispatchEvent(new windowRef.KeyboardEvent("keydown", {
    key: "Enter", bubbles: true,
  }));
  assert.equal(windowRef[API_KEY].getState().presets[0].name, "工作");

  first = windowRef.document.querySelector('[data-preset-id="missing"] .qmp-preset-apply');
  first.dispatchEvent(new windowRef.MouseEvent("contextmenu", {
    bubbles: true, cancelable: true, button: 2,
  }));
  windowRef.document.querySelector('[data-menu-action="delete"]').click();
  await new Promise((resolve) => windowRef.setTimeout(resolve, 0));
  assert.deepEqual(windowRef[API_KEY].getState().presets.map((preset) => preset.id), ["next"]);
  assert.equal(
    windowRef.document.activeElement,
    windowRef.document.querySelector('[data-preset-id="next"] .qmp-preset-apply'),
  );
});
```

- [x] **Step 5: Run the focused tests and verify RED**

Run:

```bash
node --test --test-name-pattern='flat single-target|right-click|keyboard context menu|preview and context menu|delete focuses' tests/vertical-slice.test.mjs
```

Expected: failures caused by the existing `.qmp-more` DOM, absent delegated `contextmenu`, missing keyboard menu behavior, and missing tooltip ARIA. Syntax or fixture errors are not an acceptable RED state.

### Task 2: Implement The Single-Target Preset Interaction

**Files:**
- Modify: `src/index.js`
- Test: `tests/vertical-slice.test.mjs`

- [x] **Step 1: Simplify preset markup**

Delete the unused `more` icon and render exactly one button. Keep config-derived active/pending state, but mark invalid only after capability status becomes ready.

```js
function presetHtml(preset) {
  const validity = presetValidity(preset);
  const active = sameConfig(snapshot.current, preset);
  const pending = sameConfig(pendingTarget, preset);
  const invalid = snapshot.status === "ready" && !validity.valid;
  return `<div class="qmp-preset${active ? " is-active" : ""}${pending ? " is-pending" : ""}${invalid ? " is-invalid" : ""}" data-preset-id="${escapeHtml(preset.id)}"><button class="qmp-preset-apply" aria-disabled="${!validity.valid}" aria-busy="${pending}" aria-haspopup="menu">${escapeHtml(preset.name)}</button></div>`;
}
```

- [x] **Step 2: Make preview ownership explicit**

Give the single preview a stable ID and `role="tooltip"`; set the current button's `aria-describedby`. `hidePreview()` must remove the relationship before deleting the overlay. Position above when it fits, otherwise below, with an `8px` viewport clamp.

- [x] **Step 3: Generalize the existing action menu**

Keep one `actionMenu` and add its source button. `openActionMenu(id, anchor, point)` must close any old instance, hide preview, hold the panel open, place the menu at the pointer for mouse calls or the label for keyboard calls, clamp/flip inside the viewport, and focus Rename.

Add menu key handling for `ArrowUp`, `ArrowDown`, `Home`, `End`, `Enter`, `Space`, and `Escape`. Escape restores source focus. Delete captures the next/previous stable preset ID before updating storage, then focuses that preset or `+` after render.

- [x] **Step 4: Add one delegated context-menu path**

Add a root `contextmenu` listener that acts only on `.qmp-preset-apply`, calls `preventDefault()`, cancels any drag, and opens the owned menu. Add keyboard handling for `ContextMenu` and `Shift+F10` on a focused preset. Remove the `data-action="more"` click branch and the `.qmp-more` exception in the document pointer handler.

- [x] **Step 5: Guard application and drag gestures**

`startDrag()` returns unless the event is unmodified primary-button input. `handleClick()` returns before preset application when `ctrlKey` is true. Entering real drag state hides the preview and closes the action menu. Existing `> 5px` threshold and post-drag click suppression remain unchanged.

- [x] **Step 6: Verify GREEN for interaction tests**

Run the same focused command from Task 1. Expected: all named tests pass.

- [x] **Step 7: Run all preset regressions**

Run:

```bash
node --test --test-name-pattern='preset|drag|preview|context menu|starts with no presets' tests/vertical-slice.test.mjs
```

Expected: pass with no failures, warnings, or hanging timers.

### Task 3: Apply The Flat Visual System And Deliver

**Files:**
- Modify: `src/index.js`
- Modify: `README.md`
- Modify: `tests/vertical-slice.test.mjs`
- Generate: `model-deck.js`
- Install: `~/.config/Codex++/user_scripts/local-quick-model-presets.js`

- [x] **Step 1: Replace the old preset CSS**

Use `gap:2px`; a `36px` to `112px` fit-content wrapper; transparent secondary-text buttons; neutral hover; a layout-neutral `2px` pseudo-element underline for active/pending; `.48` invalid opacity; `.65` drag opacity; and a `112px` rename state. Remove every `.qmp-more` rule. Keep the `+` outside `.qmp-presets` and draw its divider with `.qmp-add::before`.

- [x] **Step 2: Update README without losing current dirty-baseline documentation**

Replace the adjacent action-button description with:

```markdown
- Presets render as flat labels: click applies, drag reorders, hover previews,
  and right-click or macOS Control-click opens Rename/Delete. The pinned `+`
  remains outside the unlimited horizontal preset list.
```

Add both `docs/superpowers/specs/` and `docs/superpowers/plans/` to the structure section because this change created those architectural records.

- [x] **Step 3: Run full verification and build**

Run:

```bash
npm run check
git diff --check
```

Expected: every test passes, esbuild regenerates the bundle, syntax check exits 0, and Git reports no whitespace errors.

- [x] **Step 4: Review the complete diff**

Confirm no model/Fast/storage logic changed, `.qmp-more` is absent from source/bundle/tests, the generated bundle is the only install artifact, and the README matches behavior. Request independent spec and code-quality review; fix all Critical/Important findings and rerun `npm run check`.

- [x] **Step 5: Install through the existing Codex++ script surface**

Compare the built bundle to the current live file, back up only when content differs, then install atomically and record SHA-256. Confirm the registry has global and per-script enablement. Do not edit ChatGPT.app or Codex++ core.

- [x] **Step 6: Reload and verify the real app**

For maintainer verification, follow the local Runbook. Prefer `/user-scripts/reload` only when the current ready instance can transfer its official model-list cache; otherwise perform one normal ChatGPT exit and one Codex++ cold start. Select only CDP target `app://-/index.html`.

Verify: one root/style/API; no `.qmp-more`; current label underline; long-name truncation; `+` pinned; left-click preset round-trip; right-click and Control-click do not apply; drag persists without apply; upward preview and menu are mutually exclusive; no overlay residue. Restore the original official config and preset store in `finally`.

- [x] **Step 7: Final evidence**

Run `npm run check` once more after all review fixes, compare source and live SHA-256, and report the exact test count, hash, live interaction result, and any unverified visual edge.
