import assert from "node:assert/strict";
import { access, readFile, stat } from "node:fs/promises";
import { test } from "node:test";

const ROOT_URL = new URL("../", import.meta.url);
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_IEND = Buffer.from([0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
const MIT_LICENSE = `MIT License

Copyright (c) 2026 0xTotoroX

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;

async function readProjectFile(path) {
  return readFile(new URL(path, ROOT_URL), "utf8");
}

async function readProjectBytes(path) {
  return readFile(new URL(path, ROOT_URL));
}

test("package metadata exposes the Model Deck publication contract", async () => {
  const packageJson = JSON.parse(await readProjectFile("package.json"));

  assert.equal(packageJson.name, "model-deck");
  assert.equal(packageJson.private, true);
  assert.equal(
    packageJson.scripts.check,
    "npm test && npm run build && git diff --exit-code -- model-deck.js && node --check model-deck.js",
  );
});

test("build configuration targets the versioned root artifact", async () => {
  const buildScript = await readProjectFile("scripts/build.mjs");

  assert.match(buildScript, /outfile: "model-deck\.js"/);
  assert.match(buildScript, /Model Deck v0\.3\.10/);
  assert.doesNotMatch(buildScript, /dist\/quick-model-presets\.js/);
});

test("published source keeps the Codex++ compatibility identifiers", async () => {
  const source = await readProjectFile("src/index.js");

  assert.match(source, /__codexPlusQuickModelPresets/);
  assert.match(source, /codexpp\.quickModelPresets\.v1/);
});

test("README documents the public Model Deck install surface", async () => {
  const readme = await readProjectFile("README.md");

  assert.equal(readme.split("\n", 1)[0], "# Model Deck");
  assert.match(
    readme,
    /\[Codex\+\+\]\(https:\/\/github\.com\/BigPizzaV3\/CodexPlusPlus\)/,
  );
  assert.match(readme, /!\[[^\]]*\]\(assets\/model-deck-overview\.png\)/);
  assert.match(readme, /!\[[^\]]*\]\(assets\/model-deck-preset-actions\.png\)/);
  assert.match(readme, /~\/\.config\/Codex\+\+\/user_scripts\/model-deck\.js/);
  assert.match(readme, /%APPDATA%\\Codex\+\+\\user_scripts\\model-deck\.js/);
  assert.match(readme, /刷新本地清单/);
  assert.match(readme, /启用 `model-deck\.js`/);
  assert.match(readme, /重新加载用户脚本/);
  assert.match(readme, /鼠标移到输入框下方显示当前模型和推理强度的按钮/);
  assert.match(readme, /停留约 `300ms` 即可打开 Model Deck/);
  assert.doesNotMatch(readme, /例如 `5\.6 Sol · Ultra`/);
  assert.doesNotMatch(readme, /^## 设计文档$/m);
  assert.match(readme, /右键预设重命名以及删除/);
  assert.match(
    readme,
    /https:\/\/raw\.githubusercontent\.com\/0xTotoroX\/model-deck\/main\/model-deck\.js/,
  );
});

test("LICENSE contains the standard MIT text for 0xTotoroX", async () => {
  assert.equal(await readProjectFile("LICENSE"), MIT_LICENSE);
});

test("publication screenshots have expected PNG structure and dimensions", async () => {
  for (const { path, width, height } of [
    { path: "assets/model-deck-overview.png", width: 2120, height: 746 },
    { path: "assets/model-deck-preset-actions.png", width: 1184, height: 758 },
  ]) {
    const bytes = await readProjectBytes(path);
    assert.deepEqual(bytes.subarray(0, PNG_SIGNATURE.length), PNG_SIGNATURE, path);
    assert.equal(bytes.readUInt32BE(8), 13, `${path} IHDR length`);
    assert.equal(bytes.subarray(12, 16).toString("ascii"), "IHDR", `${path} IHDR type`);
    assert.equal(bytes.readUInt32BE(16), width, `${path} width`);
    assert.equal(bytes.readUInt32BE(20), height, `${path} height`);
    assert.deepEqual(bytes.subarray(-PNG_IEND.length), PNG_IEND, `${path} IEND`);
  }
});

test("root model-deck.js file exists", async () => {
  assert.equal((await stat(new URL("model-deck.js", ROOT_URL))).isFile(), true);
});

test("legacy dist userscript artifact is absent", async () => {
  await assert.rejects(access(new URL("dist/quick-model-presets.js", ROOT_URL)), {
    code: "ENOENT",
  });
});
