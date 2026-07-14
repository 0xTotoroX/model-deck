# Model Deck Public Release Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publish the current userscript as the public `0xTotoroX/model-deck` repository with one root install artifact, reproducible tests, screenshots, and preserved runtime compatibility.

**Architecture:** `src/index.js` remains the only runtime source and `scripts/build.mjs` emits the single consumer artifact `model-deck.js` at the repository root. The product name and packaging change, while `window.__codexPlusQuickModelPresets`, `codexpp.quickModelPresets.v1`, preset data, and the existing local installation filename remain compatible.

**Tech Stack:** JavaScript, Node.js test runner, jsdom, esbuild, Git, GitHub CLI.

---

### Task 1: Lock the Publication Contract

**Files:**
- Create: `tests/publication.test.mjs`
- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `scripts/build.mjs`

- [ ] **Step 1: Write the failing publication test**

```js
test("publishes Model Deck as one root userscript", async () => {
  const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  const buildScript = await readFile(new URL("../scripts/build.mjs", import.meta.url), "utf8");

  assert.equal(packageJson.name, "model-deck");
  assert.equal(packageJson.scripts.check, "npm test && npm run build && git diff --exit-code -- model-deck.js && node --check model-deck.js");
  assert.match(buildScript, /outfile: "model-deck\.js"/);
  assert.match(buildScript, /Model Deck v0\.1\.0/);
  assert.doesNotMatch(buildScript, /dist\/quick-model-presets\.js/);
});
```

Also assert that `src/index.js` still contains `__codexPlusQuickModelPresets` and `codexpp.quickModelPresets.v1`.

- [ ] **Step 2: Verify RED**

Run:

```bash
node --test tests/publication.test.mjs
```

Expected: FAIL because the package and build still publish `codex-quick-model-presets` to `dist/quick-model-presets.js`.

- [ ] **Step 3: Implement the minimal package rename**

Set the package name to `model-deck`, build to root `model-deck.js`, use the `Model Deck v0.1.0` banner, and update `check` to fail when rebuilding changes the tracked root artifact before syntax-checking it. Keep `private: true` to prevent accidental npm publication.

- [ ] **Step 4: Verify GREEN**

Run:

```bash
node --test tests/publication.test.mjs
```

Expected: PASS.

### Task 2: Build the Public Repository Surface

**Files:**
- Create: `model-deck.js`
- Create: `LICENSE`
- Create: `assets/model-deck-overview.png`
- Create: `assets/model-deck-preset-actions.png`
- Modify: `tests/publication.test.mjs`
- Modify: `.gitignore`
- Modify: `README.md`
- Modify: `docs/superpowers/specs/2026-07-14-preset-rail-design.md`
- Modify: `docs/superpowers/plans/2026-07-14-flat-preset-rail.md`
- Modify: `docs/superpowers/plans/2026-07-14-reusable-preset-default-names.md`
- Delete: `dist/quick-model-presets.js`

- [ ] **Step 1: Lock the public surface with failing tests**

Extend `tests/publication.test.mjs` to cover the README title, screenshot references, install paths, raw URL, exact MIT text, PNG signatures, root artifact, and removed legacy artifact. Run the focused test and confirm it fails only because those public files and references are not ready.

- [ ] **Step 2: Add the public assets and license**

Copy the two user-provided PNG screenshots under stable ASCII filenames, add the MIT license for 2026 `0xTotoroX`, and ignore `node_modules/`, `.DS_Store`, and `*.log`.

- [ ] **Step 3: Rewrite the README for users and contributors**

The README must lead with `Model Deck`, show the default panel and preset action screenshots, explain model/reasoning/Fast/preset behavior, provide Codex++ install paths for macOS/Linux and Windows, state non-goals, list development commands, and link the design/plan documents.

- [ ] **Step 4: Update architecture references**

Replace public product-name and artifact-path references with `Model Deck` and `model-deck.js`. Keep historical local install path and compatibility identifiers unchanged where they describe migration or runtime state.

- [ ] **Step 5: Build and remove the old artifact**

Run:

```bash
npm run build
```

Expected: root `model-deck.js` exists with the Model Deck banner; `dist/quick-model-presets.js` is deleted from Git.

### Task 3: Verify and Commit

**Files:**
- Install: `~/.config/Codex++/user_scripts/local-quick-model-presets.js`

- [ ] **Step 1: Run complete verification**

```bash
npm run check
git diff --check
node --check model-deck.js
```

Expected: all tests pass, build exits zero, the tracked `model-deck.js` remains unchanged after rebuilding, syntax validation passes, and the diff has no whitespace errors.

- [ ] **Step 2: Verify screenshots and public tree**

Confirm both PNGs decode, no local `.config` data, localStorage backup, `node_modules`, token, private CDP capture, workstation identity, or task ID is tracked, and `model-deck.js` is the only installable artifact in the standalone repository.

- [ ] **Step 3: Sync and verify the live local script**

Back up the current local userscript, install `model-deck.js` under the existing compatible filename, reload only user scripts through the Codex++ bridge, then verify one stable API/root/style instance, capability/snapshot ready, no overlay residue, and unchanged `5.6 Sol / Ultra / Standard` plus preset store.

- [ ] **Step 4: Commit the reviewed local development state**

```bash
git add -A
git diff --cached --check
git commit -m "feat: release Model Deck"
```

Expected: one release commit on the existing local `main`; no unrelated files staged. This preserves the development history locally but does not authorize pushing that history to the new public repository.

### Task 4: Publish a Clean Public History

- [ ] **Step 1: Export the verified tree into a new one-commit repository**

```bash
release_dir="$(mktemp -d)"
git archive HEAD | tar -x -C "$release_dir"
git -C "$release_dir" init -b main
git -C "$release_dir" config user.name 0xTotoroX
git -C "$release_dir" config user.email 191693694+0xTotoroX@users.noreply.github.com
git -C "$release_dir" add -A
git -C "$release_dir" commit -m "feat: release Model Deck"
cd "$release_dir"
npm ci
npm run check
```

Expected: the export contains only the verified current tree and one release commit. The local development history, old workstation paths, task ID, and previous author email remain outside the public repository.

- [ ] **Step 2: Create and push the public repository**

```bash
gh repo create 0xTotoroX/model-deck --public --source="$release_dir" --remote=origin --push --description "A hover model matrix and preset switcher for Codex++."
```

- [ ] **Step 3: Add topics and verify remote state**

```bash
gh repo edit 0xTotoroX/model-deck --add-topic codex --add-topic codexplusplus --add-topic user-script --add-topic model-switcher
gh repo view 0xTotoroX/model-deck --json name,visibility,url,defaultBranchRef
git status --short
```

Expected: public `0xTotoroX/model-deck` repository, one public release commit on `main`, topics applied, and the local source working tree clean. Do not attach the public remote to the private development branch in a way that makes an accidental history push easy.
