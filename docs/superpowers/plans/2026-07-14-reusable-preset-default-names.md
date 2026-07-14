# Reusable Preset Default Names Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make a newly saved preset use the smallest currently unused positive integer instead of exposing the historical `nextSequence` counter.

**Architecture:** Keep UUIDs as preset identity and keep `nextSequence` only as a schema-v1 compatibility field. Add one pure name allocator that derives the visible fallback name from current preset names; saving calls it without renumbering existing presets.

**Tech Stack:** JavaScript userscript, Node test runner, jsdom, esbuild.

---

### Task 1: Allocate Reusable Default Names

**Files:**
- Modify: `tests/vertical-slice.test.mjs`
- Modify: `src/index.js`
- Modify: `README.md`
- Maintainer-only: local Codex++ userscript Runbook outside this repository
- Generate: `model-deck.js`

- [ ] **Step 1: Write the failing regression tests**

Add tests that save through the real `.qmp-add` control and assert:

```js
// Empty visible rail with nextSequence: 18 must save as "1".
assert.deepEqual(state.presets.map((preset) => preset.name), ["1"]);

// Existing names "1" and "3" must remain stable and the new preset must be "2".
assert.deepEqual(state.presets.map((preset) => preset.name), ["1", "3", "2"]);
```

- [ ] **Step 2: Run the focused tests and verify RED**

Run:

```bash
node --test --test-name-pattern='smallest unused|historical preset counter' tests/vertical-slice.test.mjs
```

Expected: the new assertions fail because `savePreset()` still uses `nextSequence++`.

- [ ] **Step 3: Implement the minimal allocator**

Add a pure helper next to the store functions:

```js
function nextPresetName(presets) {
  const occupied = new Set();
  presets.forEach((preset) => {
    const name = String(preset.name || "").trim();
    if (!/^\d+$/.test(name)) return;
    const number = Number(name);
    if (Number.isSafeInteger(number) && number > 0) occupied.add(number);
  });
  let candidate = 1;
  while (occupied.has(candidate)) candidate += 1;
  return String(candidate);
}
```

In `savePreset()`, use the helper for `name` and update `nextSequence` only as a compatible high-water field:

```js
const name = nextPresetName(next.presets);
next.nextSequence = Math.max(Number(next.nextSequence) || 1, Number(name) + 1);
next.presets.push({ name, ... });
```

- [ ] **Step 4: Run focused and full verification**

Run:

```bash
node --test --test-name-pattern='smallest unused|historical preset counter' tests/vertical-slice.test.mjs
npm run check
```

Expected: focused tests pass, then the complete suite/build/syntax check exits zero.

- [ ] **Step 5: Document and deploy**

Document that numeric defaults reuse the smallest free positive integer, update the maintainer Runbook when present, install the generated bundle, reload only user scripts, and verify one root/style/API instance on the unique `app://-/index.html` target. If an existing generated numeric name is migrated, verify that only its name field changes; model, reasoning, Fast configuration, ID, and order must remain unchanged.
