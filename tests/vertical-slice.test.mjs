import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { JSDOM } from "jsdom";

const API_KEY = "__codexPlusQuickModelPresets";
const ENTRY_URL = new URL("../src/index.js", import.meta.url);

let dom;
let execution = 0;

function installDom() {
  dom = new JSDOM("", { url: "https://chatgpt.com/" });
  dom.window.structuredClone = globalThis.structuredClone;
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  return dom.window;
}

async function executeEntry() {
  const url = new URL(ENTRY_URL);
  url.searchParams.set("vertical-slice", String(execution++));
  await import(url.href);
}

function sendModelList(windowRef, id, records) {
  windowRef.dispatchEvent(
    new windowRef.CustomEvent("codex-message-from-view", {
      detail: {
        type: "mcp-request",
        request: { id, method: "model/list", params: {} },
      },
    }),
  );
  windowRef.dispatchEvent(
    new windowRef.MessageEvent("message", {
      data: {
        type: "mcp-response",
        message: { id, result: { data: records } },
      },
    }),
  );
}

function seedPresets(windowRef, presets, nextSequence = presets.length + 1) {
  windowRef.localStorage.setItem("codexpp.quickModelPresets.v1", JSON.stringify({
    schemaVersion: 1,
    revision: 1,
    nextSequence,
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

async function waitForPresetCount(windowRef, expected) {
  for (let attempt = 0; attempt < 150; attempt += 1) {
    const presets = windowRef[API_KEY].getState().presets;
    if (presets.length === expected) return presets;
    await new Promise((resolve) => windowRef.setTimeout(resolve, 20));
  }
  assert.equal(windowRef[API_KEY].getState().presets.length, expected, "preset save timed out");
}

function installOfficialMenuHarness(windowRef, options = {}) {
  const statusText = options.statusText || "5.6 Sol Standard, item 0 of 2";
  let currentModelText = options.modelText || "5.6 Sol";
  const reasoningText = options.reasoningText || "Reasoning Low";
  let currentSpeedText = options.speedText || "Speed Standard";
  const reasoningItems = options.reasoningItems || ["Low", "Ultra"];
  const modelItems = options.modelItems || ["5.6 Sol"];
  const selectedReasoningKey = options.selectedReasoningKey === undefined
    ? "low"
    : options.selectedReasoningKey;
  if (!windowRef.PointerEvent) {
    windowRef.PointerEvent = class PointerEvent extends windowRef.MouseEvent {
      constructor(type, init = {}) {
        super(type, init);
        Object.defineProperty(this, "pointerId", { value: init.pointerId ?? 0 });
      }
    };
  }
  windowRef.HTMLElement.prototype.getBoundingClientRect = () => ({
    x: 0,
    y: 0,
    width: 120,
    height: 28,
    top: 0,
    right: 120,
    bottom: 28,
    left: 0,
  });
  windowRef.HTMLElement.prototype.scrollIntoView = () => {};

  const events = new Map();
  const bodyEvents = [];
  const reasoningMenus = [];
  const reasoningOpenedForModels = [];
  const activateOnPointerSequence = (element, open) => {
    const seen = [];
    events.set(element, seen);
    for (const type of ["pointerdown", "pointerup", "click"]) {
      element.addEventListener(type, () => {
        seen.push(type);
        if (seen.slice(-3).join(",") === "pointerdown,pointerup,click") open();
      });
    }
  };

  const closeMenus = () => {
    windowRef.document.querySelectorAll('[role="menu"]').forEach((menu) => menu.remove());
    trigger.setAttribute("aria-expanded", "false");
  };
  const closeMainMenu = () => {
    const main = [...windowRef.document.querySelectorAll('[role="menu"]')].find((menu) =>
      menu.querySelector('[aria-label^="Model "]'),
    );
    main?.remove();
    trigger.setAttribute("aria-expanded", "false");
  };
  const openMainMenu = () => {
    closeMenus();
    trigger.setAttribute("aria-expanded", "true");
    const main = windowRef.document.createElement("div");
    main.setAttribute("role", "menu");
    main.setAttribute("data-state", "open");
    main.innerHTML = `
      <span role="status">${statusText}</span>
      <div role="menuitem" aria-haspopup="menu" aria-expanded="false" aria-label="Model ${currentModelText}"></div>
      <div role="menuitem" aria-haspopup="menu" aria-expanded="false" aria-label="${reasoningText}"></div>
      <div role="menuitem" aria-haspopup="menu" aria-expanded="false" aria-label="${currentSpeedText}"></div>
    `;
    const modelRow = main.querySelector('[aria-label^="Model "]');
    activateOnPointerSequence(modelRow, () => {
      windowRef.document.querySelectorAll('[role="menu"]').forEach((menu) => {
        if (menu !== main) menu.remove();
      });
      const submenu = windowRef.document.createElement("div");
      submenu.setAttribute("role", "menu");
      submenu.setAttribute("data-state", "open");
      submenu.innerHTML = modelItems
        .map((label) => `<div role="menuitem"><span>${label}</span></div>`)
        .join("");
      if (options.applyModelSelection) {
        [...submenu.querySelectorAll('[role="menuitem"]')].forEach((item, index) => {
          activateOnPointerSequence(item, () => {
            const label = modelItems[index];
            closeMenus();
            const apply = () => {
              currentModelText = label;
              trigger.textContent = `${currentModelText} Low`;
            };
            if (options.modelSelectionDelay) windowRef.setTimeout(apply, options.modelSelectionDelay);
            else apply();
          });
        });
      }
      windowRef.document.body.append(submenu);
    });
    const reasoningRow = main.querySelector('[aria-label^="Reasoning "],[aria-label^="推理强度 "]');
    if (options.staleReasoningMenu) reasoningRow.setAttribute("aria-controls", "reasoning-menu");
    activateOnPointerSequence(reasoningRow, () => {
      reasoningOpenedForModels.push(currentModelText);
      windowRef.document.querySelectorAll('[role="menu"]').forEach((menu) => {
        if (menu !== main) menu.remove();
      });
      if (options.staleReasoningMenu) {
        const stale = windowRef.document.createElement("div");
        stale.setAttribute("role", "menu");
        stale.setAttribute("data-state", "open");
        stale.innerHTML = modelItems.map((label) => `<div role="menuitem">${label}</div>`).join("");
        windowRef.document.body.append(stale);
      }
      const submenu = windowRef.document.createElement("div");
      submenu.setAttribute("role", "menu");
      submenu.setAttribute("data-state", "open");
      if (options.staleReasoningMenu) submenu.id = "reasoning-menu";
      submenu.innerHTML = reasoningItems
        .map((label) => `<div role="menuitem"><span>${label}</span></div>`)
        .join("");
      [...submenu.querySelectorAll('[role="menuitem"]')].forEach((item, index) => {
        const key = options.reasoningKeys?.[index];
        if (!key) return;
        activateOnPointerSequence(item, () => {
          const apply = () => {
            if (submenu.isConnected) trigger.setAttribute("data-selected-reasoning-effort", key);
          };
          if (options.reasoningSelectionDelay) windowRef.setTimeout(apply, options.reasoningSelectionDelay);
          else apply();
        });
      });
      reasoningMenus.push(submenu);
      windowRef.document.body.append(submenu);
    });
    const speedRow = main.querySelector('[aria-label^="Speed "],[aria-label^="速度 "]');
    if (options.applySpeedSelection) {
      activateOnPointerSequence(speedRow, () => {
        const speedItems = options.speedItems || ["Standard", "Fast"];
        windowRef.document.querySelectorAll('[role="menu"]').forEach((menu) => {
          if (menu !== main) menu.remove();
        });
        const submenu = windowRef.document.createElement("div");
        submenu.setAttribute("role", "menu");
        submenu.setAttribute("data-state", "open");
        submenu.innerHTML = speedItems
          .map((label) => `<div role="menuitem"><span>${label}</span></div>`)
          .join("");
        [...submenu.querySelectorAll('[role="menuitem"]')].forEach((item, index) => {
          activateOnPointerSequence(item, () => {
            const label = speedItems[index];
            closeMenus();
            const apply = () => { currentSpeedText = `Speed ${label}`; };
            if (options.speedSelectionDelay) windowRef.setTimeout(apply, options.speedSelectionDelay);
            else apply();
          });
        });
        windowRef.document.body.append(submenu);
      });
    }
    windowRef.document.body.append(main);
  };

  const footer = windowRef.document.createElement("footer");
  const trigger = windowRef.document.createElement("button");
  trigger.setAttribute("aria-haspopup", "menu");
  trigger.setAttribute("aria-expanded", "false");
  if (selectedReasoningKey != null) {
    trigger.setAttribute("data-selected-reasoning-effort", selectedReasoningKey);
  }
  trigger.textContent = `${currentModelText} Low`;
  footer.append(trigger);
  windowRef.document.body.append(footer);
  activateOnPointerSequence(trigger, () => {
    if (trigger.getAttribute("aria-expanded") === "true") {
      if (!options.ignoreTriggerClose) closeMainMenu();
    }
    else openMainMenu();
  });
  windowRef.document.body.addEventListener("pointerdown", (event) => {
    if (event.target === windowRef.document.body) {
      bodyEvents.push(event.type);
      closeMenus();
    }
  });
  windowRef.document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && event.isTrusted) closeMenus();
  }, { capture: true });

  return { bodyEvents, events, reasoningMenus, reasoningOpenedForModels, trigger };
}

const officialModel = {
  model: "gpt-5.6-sol",
  displayName: "GPT-5.6 Sol",
  supportedReasoningEfforts: [
    { reasoningEffort: "low", description: "Low" },
    { reasoningEffort: "ultra", description: "Ultra" },
  ],
  defaultReasoningEffort: "low",
  serviceTiers: [{ id: "priority", name: "Fast" }],
};

const expandedOfficialModel = {
  ...officialModel,
  supportedReasoningEfforts: ["low", "medium", "high", "xhigh", "max", "ultra"].map(
    (reasoningEffort) => ({ reasoningEffort }),
  ),
};

const lunaOfficialModel = {
  ...officialModel,
  model: "gpt-5.6-luna",
  displayName: "GPT-5.6 Luna",
  supportedReasoningEfforts: ["low", "medium", "high", "xhigh", "max"].map(
    (reasoningEffort) => ({ reasoningEffort }),
  ),
};

const terraOfficialModel = {
  ...expandedOfficialModel,
  model: "gpt-5.6-terra",
  displayName: "GPT-5.6 Terra",
};

const legacyOfficialModels = [
  { model: "gpt-5.5", displayName: "GPT-5.5", fast: true },
  { model: "gpt-5.4", displayName: "GPT-5.4", fast: true },
  { model: "gpt-5.4-mini", displayName: "GPT-5.4 Mini", fast: false },
].map(({ model, displayName, fast }) => ({
  ...officialModel,
  model,
  displayName,
  supportedReasoningEfforts: ["low", "medium", "high", "xhigh"].map(
    (reasoningEffort) => ({ reasoningEffort }),
  ),
  serviceTiers: [{ id: fast ? "priority" : "standard", name: fast ? "Fast" : "Standard" }],
}));

const customOfficialModel = {
  ...legacyOfficialModels[0],
  model: "grok-4.5",
  displayName: "团队自定义 Grok 4.5 长名称",
  serviceTiers: undefined,
};

const autoReviewOfficialModel = {
  ...legacyOfficialModels[2],
  model: "codex-auto-review",
  displayName: "Codex Auto Review",
};

const allVisibleModelLabels = [
  "5.6 Sol",
  "5.6 Terra",
  "5.6 Luna",
  "5.5",
  "5.4",
  "5.4 Mini",
  "Codex Auto Review",
];

afterEach(() => {
  dom?.window[API_KEY]?.destroy?.();
  dom?.window.close();
  dom = undefined;
  delete globalThis.window;
  delete globalThis.document;
});

test("captures only the correlated official model/list response", async () => {
  const windowRef = installDom();
  await executeEntry();

  windowRef.dispatchEvent(
    new windowRef.MessageEvent("message", {
      data: {
        type: "mcp-response",
        message: { id: "unrelated", result: { data: [officialModel] } },
      },
    }),
  );
  assert.equal(windowRef[API_KEY].getState().capability.status, "loading");

  sendModelList(windowRef, "models-1", [
    officialModel,
    {
      model: "custom-no-tier-contract",
      displayName: "Custom",
      supportedReasoningEfforts: [{ reasoningEffort: "future", description: "Future" }],
    },
    {
      model: "custom-standard-only",
      displayName: "Custom Standard Only",
      supportedReasoningEfforts: [{ reasoningEffort: "low", description: "Low" }],
    },
  ]);

  const state = windowRef[API_KEY].getState();
  assert.equal(state.capability.status, "ready");
  assert.equal(state.capability.generation, 1);
  assert.equal(state.modelCount, 3);
});

test("excludes Codex Auto Review from the capability snapshot", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef, { modelItems: allVisibleModelLabels });
  await executeEntry();
  sendModelList(windowRef, "models-1", [
    expandedOfficialModel,
    terraOfficialModel,
    lunaOfficialModel,
    ...legacyOfficialModels,
    autoReviewOfficialModel,
  ]);

  const snapshot = await windowRef[API_KEY].resync();

  assert.equal(windowRef[API_KEY].getState().modelCount, 6);
  assert.equal(snapshot.models.some((model) => model.key === "codex-auto-review"), false);
  assert.equal(windowRef.document.querySelector('[data-model="codex-auto-review"]'), null);
});

test("keeps the panel usable when the current official model is Auto Review", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef, {
    modelText: "Codex Auto Review",
    modelItems: allVisibleModelLabels,
  });
  await executeEntry();
  sendModelList(windowRef, "models-1", [
    expandedOfficialModel,
    terraOfficialModel,
    lunaOfficialModel,
    ...legacyOfficialModels,
    autoReviewOfficialModel,
  ]);

  windowRef[API_KEY].open();
  const snapshot = await windowRef[API_KEY].resync();

  assert.equal(snapshot.status, "ready", snapshot.message);
  assert.equal(snapshot.current.modelKey, "codex-auto-review");
  assert.equal(snapshot.models.some((model) => model.key === "codex-auto-review"), false);
  assert.equal(windowRef.document.querySelector('[data-model="codex-auto-review"]'), null);
  assert.equal(windowRef.document.querySelector(".qmp-add").disabled, true);
});

test("defaults to the three 5.6 models in the user pinned section", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef, { modelItems: allVisibleModelLabels });
  const stored = JSON.stringify({ schemaVersion: 1, revision: 0, nextSequence: 1, presets: [] });
  windowRef.localStorage.setItem("codexpp.quickModelPresets.v1", stored);
  await executeEntry();
  sendModelList(windowRef, "models-1", [
    expandedOfficialModel,
    terraOfficialModel,
    lunaOfficialModel,
    ...legacyOfficialModels,
  ]);

  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();

  const labels = (selector) => [...windowRef.document.querySelectorAll(selector)].map(
    (element) => element.textContent.trim(),
  );
  const disclosure = windowRef.document.querySelector(".qmp-other-toggle");
  const pinnedRegion = windowRef.document.querySelector(".qmp-pinned-models");
  assert.equal(windowRef.document.querySelector(".qmp-pinned-label"), null);
  assert.equal(pinnedRegion.getAttribute("role"), "group");
  assert.equal(pinnedRegion.getAttribute("aria-label"), "用户置顶");
  assert.deepEqual(labels(".qmp-pinned-models .qmp-model-name"), ["5.6 Sol", "5.6 Terra", "5.6 Luna"]);
  const firstPinnedRow = pinnedRegion.querySelector(".qmp-model");
  assert.equal(firstPinnedRow.firstElementChild.classList.contains("qmp-pin"), true);
  assert.equal(firstPinnedRow.lastElementChild.classList.contains("qmp-model-name"), true);
  assert.deepEqual(labels(".qmp-other-models .qmp-model-name"), []);
  assert.equal(disclosure.textContent.trim(), "其他模型");
  assert.equal(disclosure.getAttribute("aria-expanded"), "false");
  assert.deepEqual(windowRef[API_KEY].getState().pinnedModelKeys, [
    "gpt-5.6-sol",
    "gpt-5.6-terra",
    "gpt-5.6-luna",
  ]);

  disclosure.click();
  assert.deepEqual(labels(".qmp-other-models .qmp-model-name"), ["5.5", "5.4", "5.4 Mini"]);
  assert.equal(windowRef.document.querySelector(".qmp-other-toggle").getAttribute("aria-expanded"), "true");

  windowRef.document.querySelector(".qmp-other-toggle").click();
  assert.deepEqual(labels(".qmp-other-models .qmp-model-name"), []);
  assert.equal(windowRef.document.querySelector(".qmp-other-toggle").getAttribute("aria-expanded"), "false");
  assert.equal(windowRef.localStorage.getItem("codexpp.quickModelPresets.v1"), stored);
});

test("an explicitly empty pinned set keeps every model reachable", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef, { modelItems: allVisibleModelLabels });
  windowRef.localStorage.setItem("codexpp.quickModelPresets.v1", JSON.stringify({
    schemaVersion: 2,
    revision: 1,
    nextSequence: 1,
    pinnedModelKeys: [],
    modelColumnWidth: 112,
    presets: [],
  }));
  await executeEntry();
  sendModelList(windowRef, "models-1", [
    expandedOfficialModel,
    terraOfficialModel,
    lunaOfficialModel,
    ...legacyOfficialModels,
  ]);

  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();

  const disclosure = windowRef.document.querySelector(".qmp-other-toggle");
  assert.deepEqual(windowRef[API_KEY].getState().pinnedModelKeys, []);
  assert.equal(disclosure.getAttribute("aria-expanded"), "true");
  assert.equal(disclosure.disabled, true);
  assert.equal(windowRef.document.querySelectorAll(".qmp-other-models .qmp-model").length, 6);
});

test("one-click pin persists a custom model and unpinning keeps it visible below", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef, {
    modelItems: ["5.6 Sol", "5.6 Terra", "5.6 Luna", "团队自定义 Grok 4.5 长名称"],
  });
  await executeEntry();
  sendModelList(windowRef, "models-1", [
    expandedOfficialModel,
    terraOfficialModel,
    lunaOfficialModel,
    customOfficialModel,
  ]);

  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();
  windowRef.document.querySelector(".qmp-other-toggle").click();

  let customRow = windowRef.document.querySelector('.qmp-model[data-model-key="grok-4.5"]');
  let pin = customRow.querySelector(".qmp-pin");
  assert.equal(pin.getAttribute("aria-label"), "一键置顶 团队自定义 Grok 4.5 长名称");
  pin.click();

  customRow = windowRef.document.querySelector('.qmp-pinned-models .qmp-model[data-model-key="grok-4.5"]');
  assert.notEqual(customRow, null);
  assert.equal(customRow.querySelector(".qmp-pin").getAttribute("aria-pressed"), "true");
  assert.deepEqual(
    JSON.parse(windowRef.localStorage.getItem("codexpp.quickModelPresets.v1")).pinnedModelKeys,
    ["gpt-5.6-sol", "gpt-5.6-terra", "gpt-5.6-luna", "grok-4.5"],
  );

  customRow.querySelector(".qmp-pin").click();

  customRow = windowRef.document.querySelector('.qmp-other-models .qmp-model[data-model-key="grok-4.5"]');
  assert.notEqual(customRow, null);
  assert.equal(windowRef.document.querySelector(".qmp-other-toggle").getAttribute("aria-expanded"), "true");
  assert.equal(customRow.querySelector(".qmp-pin").getAttribute("aria-label"), "一键置顶 团队自定义 Grok 4.5 长名称");
  assert.deepEqual(
    JSON.parse(windowRef.localStorage.getItem("codexpp.quickModelPresets.v1")).pinnedModelKeys,
    ["gpt-5.6-sol", "gpt-5.6-terra", "gpt-5.6-luna"],
  );
});

test("automatically reveals a selected unpinned model", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef, {
    modelText: "5.5",
    modelItems: allVisibleModelLabels,
  });
  await executeEntry();
  sendModelList(windowRef, "models-1", [
    expandedOfficialModel,
    terraOfficialModel,
    lunaOfficialModel,
    ...legacyOfficialModels,
  ]);

  windowRef[API_KEY].open();
  const snapshot = await windowRef[API_KEY].resync();

  assert.equal(snapshot.current.modelKey, "gpt-5.5");
  assert.equal(windowRef.document.querySelector(".qmp-other-toggle").getAttribute("aria-expanded"), "true");
  assert.equal(windowRef.document.querySelector('.qmp-cell[data-model="gpt-5.5"]') !== null, true);

  windowRef.document.querySelector(".qmp-other-toggle").click();
  assert.equal(windowRef.document.querySelector(".qmp-other-toggle").getAttribute("aria-expanded"), "false");
  assert.equal(windowRef.document.querySelector('.qmp-cell[data-model="gpt-5.5"]'), null);
});

test("deduplicates model snapshots without replacing the native dispatcher", async () => {
  const windowRef = installDom();
  const originalDispatch = windowRef.dispatchEvent;
  await executeEntry();
  assert.equal(windowRef.dispatchEvent, originalDispatch);

  sendModelList(windowRef, "models-1", [officialModel]);
  sendModelList(windowRef, "models-2", [officialModel]);
  assert.equal(windowRef[API_KEY].getState().capability.generation, 1);

  windowRef[API_KEY].destroy();
  assert.equal(windowRef.dispatchEvent, originalDispatch);
});

test("reinjection preserves the correlated official model list in the same document", async () => {
  const windowRef = installDom();
  await executeEntry();
  sendModelList(windowRef, "models-1", [officialModel]);
  assert.equal(windowRef[API_KEY].getState().capability.status, "ready");

  await executeEntry();

  const state = windowRef[API_KEY].getState();
  assert.equal(state.capability.status, "ready");
  assert.equal(state.modelCount, 1);
});

test("destroy aborts probe cleanup before it can click the document body", async () => {
  const windowRef = installDom();
  const harness = installOfficialMenuHarness(windowRef, { ignoreTriggerClose: true });
  await executeEntry();
  sendModelList(windowRef, "models-1", [officialModel]);

  const resync = windowRef[API_KEY].resync();
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (harness.events.get(harness.trigger).length >= 6) break;
    await new Promise((resolve) => windowRef.setTimeout(resolve, 20));
  }
  await executeEntry();
  await resync.catch(() => {});
  await new Promise((resolve) => windowRef.setTimeout(resolve, 20));

  assert.deepEqual(harness.bodyEvents, []);
});

test("starts with no presets and renders only the pinned save control", async () => {
  const windowRef = installDom();
  await executeEntry();

  assert.equal(windowRef[API_KEY].getState().presets.length, 0);
  assert.equal(windowRef.document.querySelectorAll(".qmp-preset").length, 0);
  assert.equal(windowRef.document.querySelectorAll(".qmp-add").length, 1);
});

test("clicking add ignores a historical preset counter when choosing the visible name", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef);
  seedPresets(windowRef, [], 18);
  await executeEntry();
  sendModelList(windowRef, "models-1", [officialModel]);
  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();

  windowRef.document.querySelector(".qmp-add").click();
  const presets = await waitForPresetCount(windowRef, 1);

  assert.equal(presets[0].name, "1");
  assert.equal(
    JSON.parse(windowRef.localStorage.getItem("codexpp.quickModelPresets.v1")).nextSequence,
    18,
  );
});

test("clicking add fills the smallest unused preset name without renumbering existing presets", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef);
  seedPresets(windowRef, [
    { id: "preset-one", name: "1" },
    { id: "preset-three", name: "3" },
  ], 91);
  await executeEntry();
  sendModelList(windowRef, "models-1", [officialModel]);
  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();

  windowRef.document.querySelector(".qmp-add").click();
  const presets = await waitForPresetCount(windowRef, 3);

  assert.deepEqual(presets.map((preset) => preset.name), ["1", "3", "2"]);
  assert.deepEqual(
    presets.slice(0, 2).map((preset) => [preset.id, preset.name]),
    [["preset-one", "1"], ["preset-three", "3"]],
  );
});

test("clicking add treats zero-padded numbers as occupied when finding the smallest unused name", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef);
  seedPresets(windowRef, [
    { id: "preset-zero-padded", name: "01" },
    { id: "preset-three", name: "3" },
  ], 91);
  await executeEntry();
  sendModelList(windowRef, "models-1", [officialModel]);
  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();

  windowRef.document.querySelector(".qmp-add").click();
  const presets = await waitForPresetCount(windowRef, 3);

  assert.deepEqual(presets.map((preset) => preset.name), ["01", "3", "2"]);
});

test("runtime pointer activation reads and closes the official snapshot", async () => {
  const windowRef = installDom();
  const harness = installOfficialMenuHarness(windowRef);
  await executeEntry();
  sendModelList(windowRef, "models-1", [officialModel]);

  const snapshot = await windowRef[API_KEY].resync();

  assert.equal(
    harness.trigger.getAttribute("data-selected-reasoning-effort"),
    "low",
  );
  assert.equal(snapshot.status, "ready", snapshot.message);
  assert.deepEqual(harness.events.get(harness.trigger), [
    "pointerdown", "pointerup", "click",
    "pointerdown", "pointerup", "click",
  ]);
  const modelRowEvents = [...harness.events.entries()].find(([element]) =>
    element.getAttribute("aria-label")?.startsWith("Model "),
  )?.[1];
  assert.deepEqual(modelRowEvents, ["pointerdown", "pointerup", "click"]);
  assert.equal(windowRef.document.querySelectorAll('[role="menu"]').length, 0);
});

test("runtime binds every top-scoring model trigger and follows the hovered composer", async () => {
  const windowRef = installDom();
  const first = installOfficialMenuHarness(windowRef, {
    modelText: "5.6 Sol",
    modelItems: ["5.6 Sol", "5.6 Terra"],
    reasoningText: "Reasoning Low",
    selectedReasoningKey: "low",
  });
  const second = installOfficialMenuHarness(windowRef, {
    modelText: "5.6 Terra",
    modelItems: ["5.6 Sol", "5.6 Terra"],
    reasoningText: "Reasoning Medium",
    selectedReasoningKey: "medium",
  });
  first.trigger.append(windowRef.document.createElementNS("http://www.w3.org/2000/svg", "svg"));
  const decoy = windowRef.document.createElement("button");
  decoy.setAttribute("aria-haspopup", "menu");
  decoy.textContent = "5.6 Sol Low";
  windowRef.document.body.append(decoy);

  await executeEntry();
  sendModelList(windowRef, "models-1", [
    officialModel,
    {
      ...terraOfficialModel,
      supportedReasoningEfforts: ["low", "medium"].map((reasoningEffort) => ({ reasoningEffort })),
    },
  ]);
  await new Promise((resolve) => windowRef.setTimeout(resolve, 50));

  decoy.dispatchEvent(new windowRef.PointerEvent("pointerenter"));
  await new Promise((resolve) => windowRef.setTimeout(resolve, 350));
  assert.equal(windowRef[API_KEY].getState().visible, false);

  second.trigger.dispatchEvent(new windowRef.PointerEvent("pointerenter"));
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (windowRef[API_KEY].getState().snapshot.status === "ready") break;
    await new Promise((resolve) => windowRef.setTimeout(resolve, 100));
  }
  const secondState = windowRef[API_KEY].getState();
  assert.ok(secondState.snapshot.current, JSON.stringify(secondState));
  assert.equal(secondState.snapshot.current.modelKey, "gpt-5.6-terra");
  assert.equal(second.events.get(second.trigger).length > 0, true);
  assert.equal(first.events.get(first.trigger).length, 0);

  second.trigger.dispatchEvent(new windowRef.PointerEvent("pointerleave"));
  first.trigger.dispatchEvent(new windowRef.PointerEvent("pointerenter"));
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (windowRef[API_KEY].getState().snapshot.current?.modelKey === "gpt-5.6-sol") break;
    await new Promise((resolve) => windowRef.setTimeout(resolve, 100));
  }
  assert.equal(windowRef[API_KEY].getState().snapshot.current.modelKey, "gpt-5.6-sol");
  assert.equal(first.events.get(first.trigger).length > 0, true);
  assert.equal(windowRef.document.querySelectorAll('[role="menu"]').length, 0);
});

test("resync adopts the focused composer when split view has no hover binding", async () => {
  const windowRef = installDom();
  const first = installOfficialMenuHarness(windowRef, {
    modelText: "5.6 Sol",
    modelItems: ["5.6 Sol", "5.6 Terra"],
    reasoningText: "Reasoning Low",
    selectedReasoningKey: "low",
  });
  const second = installOfficialMenuHarness(windowRef, {
    modelText: "5.6 Terra",
    modelItems: ["5.6 Sol", "5.6 Terra"],
    reasoningText: "Reasoning Medium",
    selectedReasoningKey: "medium",
  });
  const composerInput = windowRef.document.createElement("textarea");
  second.trigger.parentElement.append(composerInput);

  await executeEntry();
  sendModelList(windowRef, "models-1", [
    officialModel,
    {
      ...terraOfficialModel,
      supportedReasoningEfforts: ["low", "medium"].map((reasoningEffort) => ({ reasoningEffort })),
    },
  ]);
  await new Promise((resolve) => windowRef.setTimeout(resolve, 50));
  composerInput.focus();

  const snapshot = await windowRef[API_KEY].resync();

  assert.equal(snapshot.status, "ready", snapshot.message);
  assert.equal(snapshot.current.modelKey, "gpt-5.6-terra");
  assert.equal(second.events.get(second.trigger).length > 0, true);
  assert.equal(first.events.get(first.trigger).length, 0);
  assert.equal(windowRef[API_KEY].getState().snapshot.current.modelKey, "gpt-5.6-terra");
});

test("runtime rejects a tied model-trigger group inside one composer", async () => {
  const windowRef = installDom();
  windowRef.PointerEvent ||= windowRef.MouseEvent;
  windowRef.HTMLElement.prototype.getBoundingClientRect = () => ({
    x: 0,
    y: 0,
    width: 120,
    height: 28,
    top: 0,
    right: 120,
    bottom: 28,
    left: 0,
  });
  const footer = windowRef.document.createElement("footer");
  const first = windowRef.document.createElement("button");
  const second = windowRef.document.createElement("button");
  [first, second].forEach((trigger) => {
    trigger.setAttribute("aria-haspopup", "menu");
    trigger.textContent = "5.6 Sol Low";
    footer.append(trigger);
  });
  windowRef.document.body.append(footer);

  await executeEntry();
  sendModelList(windowRef, "models-1", [officialModel]);
  await new Promise((resolve) => windowRef.setTimeout(resolve, 50));

  first.dispatchEvent(new windowRef.PointerEvent("pointerenter"));
  await new Promise((resolve) => windowRef.setTimeout(resolve, 350));
  assert.equal(windowRef[API_KEY].getState().visible, false);
});

test("preset application stays on its originating composer while hover moves elsewhere", async () => {
  const windowRef = installDom();
  const first = installOfficialMenuHarness(windowRef, {
    modelText: "5.6 Sol",
    modelItems: ["5.6 Sol", "5.6 Terra"],
    reasoningText: "Reasoning Low",
    reasoningItems: ["Low", "Medium"],
    reasoningKeys: ["low", "medium"],
    selectedReasoningKey: "low",
    applyModelSelection: true,
    modelSelectionDelay: 350,
  });
  const second = installOfficialMenuHarness(windowRef, {
    modelText: "5.6 Terra",
    modelItems: ["5.6 Sol", "5.6 Terra"],
    reasoningText: "Reasoning Low",
    reasoningItems: ["Low", "Medium"],
    reasoningKeys: ["low", "medium"],
    selectedReasoningKey: "low",
    applyModelSelection: true,
  });
  windowRef.localStorage.setItem("codexpp.quickModelPresets.v1", JSON.stringify({
    schemaVersion: 1,
    revision: 1,
    nextSequence: 2,
    presets: [{
      id: "preset-terra-medium",
      name: "Terra Medium",
      modelKey: "gpt-5.6-terra",
      modelLabel: "5.6 Terra",
      reasoningKey: "medium",
      reasoningLabel: "Medium",
      fastEnabled: false,
    }],
  }));

  await executeEntry();
  sendModelList(windowRef, "models-1", [
    officialModel,
    {
      ...terraOfficialModel,
      supportedReasoningEfforts: ["low", "medium"].map((reasoningEffort) => ({ reasoningEffort })),
    },
  ]);
  await new Promise((resolve) => windowRef.setTimeout(resolve, 50));
  first.trigger.dispatchEvent(new windowRef.PointerEvent("pointerenter"));
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (windowRef[API_KEY].getState().snapshot.current?.modelKey === "gpt-5.6-sol") break;
    await new Promise((resolve) => windowRef.setTimeout(resolve, 100));
  }

  windowRef.document.querySelector(".qmp-preset-apply").click();
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const modelActivated = [...first.events.entries()].some(([element, events]) =>
      element.getAttribute("role") === "menuitem" &&
      element.textContent.trim() === "5.6 Terra" &&
      events.length >= 3,
    );
    if (modelActivated) break;
    await new Promise((resolve) => windowRef.setTimeout(resolve, 100));
  }
  first.trigger.dispatchEvent(new windowRef.PointerEvent("pointerleave"));
  second.trigger.dispatchEvent(new windowRef.PointerEvent("pointerenter"));
  second.trigger.parentElement.remove();

  for (let attempt = 0; attempt < 50; attempt += 1) {
    const state = windowRef[API_KEY].getState();
    if (state.interaction === "idle" && !state.pendingTarget) break;
    await new Promise((resolve) => windowRef.setTimeout(resolve, 100));
  }

  assert.match(first.trigger.textContent, /5\.6 Terra/);
  assert.equal(first.trigger.getAttribute("data-selected-reasoning-effort"), "medium");
  assert.equal(second.trigger.getAttribute("data-selected-reasoning-effort"), "low");
});

test("removing an old composer does not cancel a newer queued preset intent", async () => {
  const windowRef = installDom();
  const first = installOfficialMenuHarness(windowRef, {
    modelText: "5.6 Sol",
    modelItems: ["5.6 Sol", "5.6 Terra"],
    reasoningText: "Reasoning Low",
    reasoningItems: ["Low", "Medium"],
    reasoningKeys: ["low", "medium"],
    selectedReasoningKey: "low",
    applyModelSelection: true,
    modelSelectionDelay: 500,
  });
  const second = installOfficialMenuHarness(windowRef, {
    modelText: "5.6 Sol",
    modelItems: ["5.6 Sol", "5.6 Terra"],
    reasoningText: "Reasoning Low",
    reasoningItems: ["Low", "Medium"],
    reasoningKeys: ["low", "medium"],
    selectedReasoningKey: "low",
    applyModelSelection: true,
  });
  windowRef.localStorage.setItem("codexpp.quickModelPresets.v1", JSON.stringify({
    schemaVersion: 1,
    revision: 1,
    nextSequence: 2,
    presets: [{
      id: "preset-terra-medium",
      name: "Terra Medium",
      modelKey: "gpt-5.6-terra",
      modelLabel: "5.6 Terra",
      reasoningKey: "medium",
      reasoningLabel: "Medium",
      fastEnabled: false,
    }],
  }));

  await executeEntry();
  sendModelList(windowRef, "models-1", [
    officialModel,
    {
      ...terraOfficialModel,
      supportedReasoningEfforts: ["low", "medium"].map((reasoningEffort) => ({ reasoningEffort })),
    },
  ]);
  await new Promise((resolve) => windowRef.setTimeout(resolve, 50));
  first.trigger.dispatchEvent(new windowRef.PointerEvent("pointerenter"));
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (windowRef[API_KEY].getState().snapshot.current?.modelKey === "gpt-5.6-sol") break;
    await new Promise((resolve) => windowRef.setTimeout(resolve, 100));
  }

  windowRef.document.querySelector(".qmp-preset-apply").click();
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const modelActivated = [...first.events.entries()].some(([element, events]) =>
      element.getAttribute("role") === "menuitem" &&
      element.textContent.trim() === "5.6 Terra" &&
      events.length >= 3,
    );
    if (modelActivated) break;
    await new Promise((resolve) => windowRef.setTimeout(resolve, 100));
  }

  first.trigger.dispatchEvent(new windowRef.PointerEvent("pointerleave"));
  second.trigger.dispatchEvent(new windowRef.PointerEvent("pointerenter"));
  windowRef.document.querySelector(".qmp-preset-apply").click();
  first.trigger.parentElement.remove();

  for (let attempt = 0; attempt < 50; attempt += 1) {
    const state = windowRef[API_KEY].getState();
    if (state.interaction === "idle" && !state.pendingTarget) break;
    await new Promise((resolve) => windowRef.setTimeout(resolve, 100));
  }

  assert.match(second.trigger.textContent, /5\.6 Terra/);
  assert.equal(second.trigger.getAttribute("data-selected-reasoning-effort"), "medium");
});

test("runtime closes the panel when its active model trigger is removed", async () => {
  const windowRef = installDom();
  const first = installOfficialMenuHarness(windowRef, {
    modelText: "5.6 Sol",
    modelItems: ["5.6 Sol", "5.6 Terra"],
  });
  installOfficialMenuHarness(windowRef, {
    modelText: "5.6 Terra",
    modelItems: ["5.6 Sol", "5.6 Terra"],
    selectedReasoningKey: "medium",
  });
  await executeEntry();
  sendModelList(windowRef, "models-1", [
    officialModel,
    {
      ...terraOfficialModel,
      supportedReasoningEfforts: ["low", "medium"].map((reasoningEffort) => ({ reasoningEffort })),
    },
  ]);
  await new Promise((resolve) => windowRef.setTimeout(resolve, 50));
  first.trigger.dispatchEvent(new windowRef.PointerEvent("pointerenter"));
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (windowRef[API_KEY].getState().snapshot.status === "ready") break;
    await new Promise((resolve) => windowRef.setTimeout(resolve, 100));
  }
  assert.equal(windowRef[API_KEY].getState().visible, true);

  first.trigger.parentElement.remove();
  await new Promise((resolve) => windowRef.setTimeout(resolve, 100));

  const state = windowRef[API_KEY].getState();
  assert.equal(state.visible, false);
  assert.equal(state.interaction, "idle");
  assert.equal(state.pendingTarget, null);
});

test("repeated pointerenter on one model trigger does not postpone panel opening", async () => {
  const windowRef = installDom();
  const harness = installOfficialMenuHarness(windowRef);
  await executeEntry();
  sendModelList(windowRef, "models-1", [officialModel]);
  await new Promise((resolve) => windowRef.setTimeout(resolve, 50));

  harness.trigger.dispatchEvent(new windowRef.PointerEvent("pointerenter"));
  await new Promise((resolve) => windowRef.setTimeout(resolve, 150));
  harness.trigger.dispatchEvent(new windowRef.PointerEvent("pointerenter"));
  await new Promise((resolve) => windowRef.setTimeout(resolve, 150));
  harness.trigger.dispatchEvent(new windowRef.PointerEvent("pointerenter"));
  await new Promise((resolve) => windowRef.setTimeout(resolve, 150));

  assert.equal(windowRef[API_KEY].getState().visible, true);
});

test("runtime uses model/list reasoning levels even when the UI menu exposes fewer items", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef, {
    statusText: "5.6 Sol Standard, item 3 of 5",
    reasoningText: "推理强度 极高",
    reasoningItems: ["轻度", "中", "高", "极高", "极高 更快消耗使用额度"],
    selectedReasoningKey: "xhigh",
    modelItems: ["5.6 Sol", "5.6 Luna"],
  });
  await executeEntry();
  sendModelList(windowRef, "models-1", [expandedOfficialModel, lunaOfficialModel]);

  const snapshot = await windowRef[API_KEY].resync();

  assert.equal(snapshot.status, "ready", snapshot.message);
  assert.equal(snapshot.current.reasoningKey, "xhigh");
  assert.deepEqual(
    snapshot.models.find((model) => model.key === "gpt-5.6-sol").reasoningOptions.map((option) => option.key),
    ["low", "medium", "high", "xhigh", "max", "ultra"],
  );
  assert.deepEqual(snapshot.reasoningOrder, ["low", "medium", "high", "xhigh", "max", "ultra"]);
  assert.equal(
    windowRef.document.querySelector('.qmp-cell[data-model="gpt-5.6-sol"][data-reasoning="max"]').disabled,
    false,
  );
  assert.equal(
    windowRef.document.querySelector('.qmp-cell[data-model="gpt-5.6-luna"][data-reasoning="ultra"]').disabled,
    true,
  );
});

test("Grok 4.5 exposes only verified reasoning levels while preserving an unsupported current level", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef, {
    modelText: "团队自定义 Grok 4.5 长名称",
    modelItems: ["5.6 Sol", "团队自定义 Grok 4.5 长名称"],
    reasoningText: "Reasoning Extra high",
    selectedReasoningKey: "xhigh",
  });
  await executeEntry();
  sendModelList(windowRef, "models-1", [expandedOfficialModel, customOfficialModel]);

  windowRef[API_KEY].open();
  const snapshot = await windowRef[API_KEY].resync();

  const grok = snapshot.models.find((model) => model.key === "grok-4.5");
  const unsupportedCurrent = windowRef.document.querySelector(
    '.qmp-cell[data-model="grok-4.5"][data-reasoning="xhigh"]',
  );
  assert.equal(snapshot.status, "ready", snapshot.message);
  assert.equal(snapshot.current.modelKey, "grok-4.5");
  assert.equal(snapshot.current.reasoningKey, "xhigh");
  assert.equal(snapshot.current.reasoningSupported, false);
  assert.deepEqual(grok.reasoningOptions.map((option) => option.key), ["low", "medium", "high"]);
  assert.match(snapshot.message, /Grok 4\.5 仅支持 Low \/ Medium \/ High/);
  assert.equal(unsupportedCurrent.disabled, true);
  assert.equal(unsupportedCurrent.classList.contains("is-unsupported-current"), true);
  assert.match(unsupportedCurrent.title, /Grok 4\.5 仅支持 Low \/ Medium \/ High/);
});

test("Fast does not disable Standard-compatible model cells", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef, {
    speedText: "Speed Fast",
    modelItems: ["5.6 Sol", "5.4 Mini"],
  });
  await executeEntry();
  sendModelList(windowRef, "models-1", [
    officialModel,
    {
      ...officialModel,
      model: "gpt-5.4-mini",
      displayName: "GPT-5.4 Mini",
      serviceTiers: [{ id: "standard", name: "Standard" }],
    },
  ]);

  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();
  windowRef.document.querySelector(".qmp-other-toggle").click();
  const cell = windowRef.document.querySelector(
    '.qmp-cell[data-model="gpt-5.4-mini"][data-reasoning="low"]',
  );

  assert.equal(cell.disabled, false);
  cell.click();
  assert.deepEqual(windowRef[API_KEY].getState().pendingTarget, {
    modelKey: "gpt-5.4-mini",
    reasoningKey: "low",
    fastEnabled: false,
  });
});

test("clicking a preset immediately marks its target as pending", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef);
  windowRef.localStorage.setItem("codexpp.quickModelPresets.v1", JSON.stringify({
    schemaVersion: 1,
    revision: 1,
    nextSequence: 2,
    presets: [{
      id: "preset-ultra",
      name: "1",
      modelKey: "gpt-5.6-sol",
      modelLabel: "5.6 Sol",
      reasoningKey: "ultra",
      reasoningLabel: "Ultra",
      fastEnabled: false,
    }],
  }));
  await executeEntry();
  sendModelList(windowRef, "models-1", [officialModel]);
  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();

  const apply = windowRef.document.querySelector(".qmp-preset-apply");
  apply.focus();
  apply.click();

  assert.equal(windowRef.document.querySelector(".qmp-preset").classList.contains("is-pending"), true);
  assert.equal(windowRef.document.querySelector(".qmp-preset-apply").getAttribute("aria-busy"), "true");
  assert.equal(windowRef.document.activeElement, windowRef.document.querySelector(".qmp-preset-apply"));
});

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
    bubbles: true,
    cancelable: true,
    button: 2,
    clientX: 40,
    clientY: 20,
  });

  assert.equal(apply.dispatchEvent(rightClick), false);
  assert.equal(windowRef.document.querySelectorAll("[data-codexpp-qmp-actions]").length, 1);
  assert.equal(windowRef[API_KEY].getState().pendingTarget, null);

  apply.dispatchEvent(new windowRef.PointerEvent("pointerdown", {
    bubbles: true,
    button: 0,
    buttons: 1,
    ctrlKey: true,
    pointerId: 4,
  }));
  apply.dispatchEvent(new windowRef.MouseEvent("click", {
    bubbles: true,
    cancelable: true,
    button: 0,
    ctrlKey: true,
  }));
  apply.dispatchEvent(new windowRef.MouseEvent("contextmenu", {
    bubbles: true,
    cancelable: true,
    button: 0,
    ctrlKey: true,
  }));

  assert.equal(captures, 0);
  assert.equal(windowRef[API_KEY].getState().pendingTarget, null);
  assert.equal(windowRef.document.querySelectorAll("[data-codexpp-qmp-actions]").length, 1);
});

test("preset action menu gives Rename and Delete matching icons", async () => {
  const windowRef = installDom();
  seedPresets(windowRef, [{}]);
  await executeEntry();

  const apply = windowRef.document.querySelector(".qmp-preset-apply");
  apply.dispatchEvent(new windowRef.MouseEvent("contextmenu", {
    bubbles: true,
    cancelable: true,
    button: 2,
  }));

  const renameIcon = windowRef.document.querySelector('[data-menu-action="rename"] svg');
  const deleteIcon = windowRef.document.querySelector('[data-menu-action="delete"] svg');
  const css = windowRef.document.querySelector("#codexpp-qmp-style").textContent;
  assert.notEqual(renameIcon, null);
  assert.notEqual(deleteIcon, null);
  assert.equal(renameIcon.getAttribute("width"), "14");
  assert.equal(renameIcon.getAttribute("height"), "14");
  assert.equal(deleteIcon.getAttribute("width"), "14");
  assert.equal(deleteIcon.getAttribute("height"), "14");
  assert.notEqual(renameIcon.innerHTML, deleteIcon.innerHTML);
  assert.match(css, /\[data-codexpp-qmp-actions\] svg\{flex:0 0 14px\}/);
});

test("keyboard context menu moves focus and Escape restores the preset", async () => {
  const windowRef = installDom();
  seedPresets(windowRef, [{}]);
  await executeEntry();
  const apply = windowRef.document.querySelector(".qmp-preset-apply");
  apply.focus();

  apply.dispatchEvent(new windowRef.KeyboardEvent("keydown", {
    key: "ContextMenu",
    bubbles: true,
    cancelable: true,
  }));
  let menu = windowRef.document.querySelector("[data-codexpp-qmp-actions]");
  let items = [...menu.querySelectorAll('[role="menuitem"]')];
  assert.equal(windowRef.document.activeElement, items[0]);

  items[0].dispatchEvent(new windowRef.KeyboardEvent("keydown", {
    key: "End",
    bubbles: true,
    cancelable: true,
  }));
  assert.equal(windowRef.document.activeElement, items[1]);
  items[1].dispatchEvent(new windowRef.KeyboardEvent("keydown", {
    key: "Home",
    bubbles: true,
    cancelable: true,
  }));
  assert.equal(windowRef.document.activeElement, items[0]);
  items[0].dispatchEvent(new windowRef.KeyboardEvent("keydown", {
    key: "ArrowDown",
    bubbles: true,
    cancelable: true,
  }));
  assert.equal(windowRef.document.activeElement, items[1]);
  items[1].dispatchEvent(new windowRef.KeyboardEvent("keydown", {
    key: "Escape",
    bubbles: true,
    cancelable: true,
  }));
  menu = windowRef.document.querySelector("[data-codexpp-qmp-actions]");
  assert.equal(menu.dataset.state, "closed");
  assert.equal(menu.getAttribute("aria-hidden"), "true");
  assert.equal(windowRef.document.activeElement, apply);
  await new Promise((resolve) => windowRef.setTimeout(resolve, 130));
  assert.equal(windowRef.document.querySelector("[data-codexpp-qmp-actions]"), null);

  apply.dispatchEvent(new windowRef.KeyboardEvent("keydown", {
    key: "F10",
    shiftKey: true,
    bubbles: true,
    cancelable: true,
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

  let apply = windowRef.document.querySelector(".qmp-preset-apply");
  apply.dispatchEvent(new windowRef.PointerEvent("pointerover", {
    bubbles: true,
    relatedTarget: null,
  }));
  windowRef.dispatchEvent(new windowRef.StorageEvent("storage", {
    key: "codexpp.quickModelPresets.v1",
  }));
  await new Promise((resolve) => windowRef.setTimeout(resolve, 140));
  assert.equal(windowRef.document.querySelector("[data-codexpp-qmp-preview]"), null);

  apply = windowRef.document.querySelector(".qmp-preset-apply");
  apply.dispatchEvent(new windowRef.PointerEvent("pointerover", {
    bubbles: true,
    relatedTarget: null,
  }));
  await new Promise((resolve) => windowRef.setTimeout(resolve, 140));
  const preview = windowRef.document.querySelector("[data-codexpp-qmp-preview]");
  assert.equal(preview.getAttribute("role"), "tooltip");
  assert.equal(preview.textContent.includes("胜大超市"), true);
  assert.equal(apply.getAttribute("aria-describedby"), preview.id);

  apply.dispatchEvent(new windowRef.PointerEvent("pointerout", {
    bubbles: true,
    relatedTarget: null,
  }));
  assert.equal(preview.dataset.state, "closed");
  assert.equal(preview.getAttribute("aria-hidden"), "true");
  assert.equal(apply.hasAttribute("aria-describedby"), false);
  await new Promise((resolve) => windowRef.setTimeout(resolve, 130));
  assert.equal(windowRef.document.querySelector("[data-codexpp-qmp-preview]"), null);

  apply.dispatchEvent(new windowRef.PointerEvent("pointerover", {
    bubbles: true,
    relatedTarget: null,
  }));
  await new Promise((resolve) => windowRef.setTimeout(resolve, 140));
  assert.notEqual(windowRef.document.querySelector("[data-codexpp-qmp-preview]"), null);

  apply.dispatchEvent(new windowRef.MouseEvent("contextmenu", {
    bubbles: true,
    cancelable: true,
    button: 2,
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
    bubbles: true,
    cancelable: true,
    button: 2,
  }));
  windowRef.document.querySelector('[data-menu-action="rename"]').click();
  const input = windowRef.document.querySelector(".qmp-rename");
  input.value = "  工作  ";
  input.dispatchEvent(new windowRef.KeyboardEvent("keydown", {
    key: "Enter",
    bubbles: true,
  }));
  assert.equal(windowRef[API_KEY].getState().presets[0].name, "工作");
  assert.equal(
    windowRef.document.activeElement,
    windowRef.document.querySelector('[data-preset-id="missing"] .qmp-preset-apply'),
  );

  first = windowRef.document.querySelector('[data-preset-id="missing"] .qmp-preset-apply');
  first.dispatchEvent(new windowRef.MouseEvent("contextmenu", {
    bubbles: true,
    cancelable: true,
    button: 2,
  }));
  windowRef.document.querySelector('[data-menu-action="rename"]').click();
  const emptyInput = windowRef.document.querySelector(".qmp-rename");
  emptyInput.value = "   ";
  emptyInput.dispatchEvent(new windowRef.KeyboardEvent("keydown", {
    key: "Enter",
    bubbles: true,
  }));
  assert.equal(windowRef[API_KEY].getState().presets[0].name, "工作");

  first = windowRef.document.querySelector('[data-preset-id="missing"] .qmp-preset-apply');
  first.dispatchEvent(new windowRef.MouseEvent("contextmenu", {
    bubbles: true,
    cancelable: true,
    button: 2,
  }));
  windowRef.document.querySelector('[data-menu-action="delete"]').click();
  await new Promise((resolve) => windowRef.setTimeout(resolve, 0));
  assert.deepEqual(windowRef[API_KEY].getState().presets.map((preset) => preset.id), ["next"]);
  assert.equal(
    windowRef.document.activeElement,
    windowRef.document.querySelector('[data-preset-id="next"] .qmp-preset-apply'),
  );
});

test("rename survives background render and blur does not swallow the next preset click", async () => {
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

  const first = windowRef.document.querySelector('[data-preset-id="missing"] .qmp-preset-apply');
  first.dispatchEvent(new windowRef.MouseEvent("contextmenu", {
    bubbles: true,
    cancelable: true,
    button: 2,
  }));
  windowRef.document.querySelector('[data-menu-action="rename"]').click();
  const input = windowRef.document.querySelector(".qmp-rename");
  input.value = "草稿";

  windowRef.dispatchEvent(new windowRef.StorageEvent("storage", {
    key: "codexpp.quickModelPresets.v1",
  }));
  assert.equal(windowRef.document.querySelector(".qmp-rename")?.value, "草稿");

  const next = windowRef.document.querySelector('[data-preset-id="next"] .qmp-preset-apply');
  next.focus();
  next.click();
  await new Promise((resolve) => windowRef.setTimeout(resolve, 0));

  const state = windowRef[API_KEY].getState();
  assert.equal(state.presets[0].name, "草稿");
  assert.equal(state.pendingTarget?.reasoningKey, "ultra");
  assert.equal(
    windowRef.document.activeElement,
    windowRef.document.querySelector('[data-preset-id="next"] .qmp-preset-apply'),
  );
});

test("opening another preset menu commits rename without closing the menu", async () => {
  const windowRef = installDom();
  seedPresets(windowRef, [
    { id: "first", name: "旧名" },
    { id: "second", name: "2" },
  ]);
  await executeEntry();

  const first = windowRef.document.querySelector('[data-preset-id="first"] .qmp-preset-apply');
  first.dispatchEvent(new windowRef.MouseEvent("contextmenu", {
    bubbles: true,
    cancelable: true,
    button: 2,
  }));
  windowRef.document.querySelector('[data-menu-action="rename"]').click();
  windowRef.document.querySelector(".qmp-rename").value = "草稿";

  const second = windowRef.document.querySelector('[data-preset-id="second"] .qmp-preset-apply');
  second.dispatchEvent(new windowRef.MouseEvent("contextmenu", {
    bubbles: true,
    cancelable: true,
    button: 2,
  }));
  await new Promise((resolve) => windowRef.setTimeout(resolve, 0));

  assert.equal(windowRef[API_KEY].getState().presets[0].name, "草稿");
  const menu = windowRef.document.querySelector("[data-codexpp-qmp-actions]");
  assert.notEqual(menu, null);
  assert.equal(windowRef.document.activeElement, menu.querySelector('[data-menu-action="rename"]'));
});

test("preset drag captures the pointer on the apply button instead of the panel root", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef);
  windowRef.localStorage.setItem("codexpp.quickModelPresets.v1", JSON.stringify({
    schemaVersion: 1,
    revision: 1,
    nextSequence: 2,
    presets: [{
      id: "preset-ultra",
      name: "1",
      modelKey: "gpt-5.6-sol",
      modelLabel: "5.6 Sol",
      reasoningKey: "ultra",
      reasoningLabel: "Ultra",
      fastEnabled: false,
    }],
  }));
  await executeEntry();
  sendModelList(windowRef, "models-1", [officialModel]);
  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();

  const root = windowRef.document.querySelector("[data-codexpp-qmp-root]");
  const apply = root.querySelector(".qmp-preset-apply");
  const captures = [];
  root.setPointerCapture = (pointerId) => captures.push({ element: root, pointerId });
  apply.setPointerCapture = (pointerId) => captures.push({ element: apply, pointerId });

  apply.dispatchEvent(new windowRef.PointerEvent("pointerdown", {
    bubbles: true,
    button: 0,
    buttons: 1,
    clientX: 10,
    clientY: 10,
    pointerId: 7,
  }));
  assert.equal(captures.length, 1);
  assert.equal(captures[0].element, apply);

  apply.dispatchEvent(new windowRef.PointerEvent("pointermove", {
    bubbles: true,
    button: 0,
    buttons: 1,
    clientX: 16,
    clientY: 10,
    pointerId: 7,
  }));
  assert.equal(captures.length, 1);
});

test("Escape cancels a pre-threshold preset press without applying on release", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef);
  seedPresets(windowRef, [{ id: "target" }]);
  await executeEntry();
  sendModelList(windowRef, "models-1", [officialModel]);
  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();

  const apply = windowRef.document.querySelector(".qmp-preset-apply");
  apply.dispatchEvent(new windowRef.PointerEvent("pointerdown", {
    bubbles: true,
    button: 0,
    buttons: 1,
    clientX: 10,
    clientY: 10,
    pointerId: 13,
  }));
  windowRef.document.dispatchEvent(new windowRef.KeyboardEvent("keydown", {
    key: "Escape",
    bubbles: true,
    cancelable: true,
  }));
  apply.dispatchEvent(new windowRef.PointerEvent("pointerup", {
    bubbles: true,
    button: 0,
    buttons: 0,
    clientX: 10,
    clientY: 10,
    pointerId: 13,
  }));
  apply.click();
  assert.equal(windowRef[API_KEY].getState().pendingTarget, null);

  apply.dispatchEvent(new windowRef.PointerEvent("pointerdown", {
    bubbles: true,
    button: 0,
    buttons: 1,
    clientX: 10,
    clientY: 10,
    pointerId: 14,
  }));
  apply.dispatchEvent(new windowRef.PointerEvent("pointerup", {
    bubbles: true,
    button: 0,
    buttons: 0,
    clientX: 10,
    clientY: 10,
    pointerId: 14,
  }));
  apply.click();
  assert.equal(windowRef[API_KEY].getState().pendingTarget?.reasoningKey, "ultra");
});

test("pointercancel leaves the next keyboard click available", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef);
  seedPresets(windowRef, [{ id: "target" }]);
  await executeEntry();
  sendModelList(windowRef, "models-1", [officialModel]);
  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();

  const apply = windowRef.document.querySelector(".qmp-preset-apply");
  apply.dispatchEvent(new windowRef.PointerEvent("pointerdown", {
    bubbles: true,
    button: 0,
    buttons: 1,
    clientX: 10,
    clientY: 10,
    pointerId: 15,
  }));
  apply.dispatchEvent(new windowRef.PointerEvent("pointercancel", {
    bubbles: true,
    button: 0,
    buttons: 0,
    clientX: 10,
    clientY: 10,
    pointerId: 15,
  }));
  apply.focus();
  apply.click();

  assert.equal(windowRef[API_KEY].getState().pendingTarget?.reasoningKey, "ultra");
});

test("pointercancel after pre-threshold Escape clears release-click suppression", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef);
  seedPresets(windowRef, [{ id: "target" }]);
  await executeEntry();
  sendModelList(windowRef, "models-1", [officialModel]);
  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();

  const apply = windowRef.document.querySelector(".qmp-preset-apply");
  apply.dispatchEvent(new windowRef.PointerEvent("pointerdown", {
    bubbles: true,
    button: 0,
    buttons: 1,
    clientX: 10,
    clientY: 10,
    pointerId: 18,
  }));
  windowRef.document.dispatchEvent(new windowRef.KeyboardEvent("keydown", {
    key: "Escape",
    bubbles: true,
    cancelable: true,
  }));
  apply.dispatchEvent(new windowRef.PointerEvent("pointercancel", {
    bubbles: true,
    button: 0,
    buttons: 0,
    clientX: 10,
    clientY: 10,
    pointerId: 18,
  }));
  apply.focus();
  apply.click();

  assert.equal(windowRef[API_KEY].getState().pendingTarget?.reasoningKey, "ultra");
});

test("Escape after active drag leaves the replacement preset clickable", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef);
  seedPresets(windowRef, [{ id: "target" }]);
  await executeEntry();
  sendModelList(windowRef, "models-1", [officialModel]);
  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();

  const original = windowRef.document.querySelector(".qmp-preset-apply");
  original.dispatchEvent(new windowRef.PointerEvent("pointerdown", {
    bubbles: true,
    button: 0,
    buttons: 1,
    clientX: 10,
    clientY: 10,
    pointerId: 16,
  }));
  original.dispatchEvent(new windowRef.PointerEvent("pointermove", {
    bubbles: true,
    button: 0,
    buttons: 1,
    clientX: 16,
    clientY: 10,
    pointerId: 16,
  }));
  windowRef.document.dispatchEvent(new windowRef.KeyboardEvent("keydown", {
    key: "Escape",
    bubbles: true,
    cancelable: true,
  }));

  const replacement = windowRef.document.querySelector(".qmp-preset-apply");
  assert.notEqual(replacement, original);
  replacement.focus();
  replacement.click();

  assert.equal(windowRef[API_KEY].getState().pendingTarget?.reasoningKey, "ultra");
});

test("preset drag persists DOM, public, and localStorage order without applying", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef);
  seedPresets(windowRef, [
    { id: "first", name: "1" },
    { id: "second", name: "2", reasoningKey: "low", reasoningLabel: "Low" },
    { id: "third", name: "3" },
  ]);
  await executeEntry();
  sendModelList(windowRef, "models-1", [officialModel]);
  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();

  let apply = windowRef.document.querySelector('[data-preset-id="first"] .qmp-preset-apply');
  apply.setPointerCapture = () => {};
  apply.dispatchEvent(new windowRef.PointerEvent("pointerdown", {
    bubbles: true,
    button: 0,
    buttons: 1,
    clientX: 10,
    clientY: 10,
    pointerId: 12,
  }));
  apply.dispatchEvent(new windowRef.PointerEvent("pointermove", {
    bubbles: true,
    button: 0,
    buttons: 1,
    clientX: 500,
    clientY: 10,
    pointerId: 12,
  }));
  apply.dispatchEvent(new windowRef.PointerEvent("pointerup", {
    bubbles: true,
    button: 0,
    buttons: 0,
    clientX: 500,
    clientY: 10,
    pointerId: 12,
  }));

  const expected = ["second", "third", "first"];
  const domOrder = [...windowRef.document.querySelectorAll(".qmp-preset")]
    .map((preset) => preset.dataset.presetId);
  const publicOrder = windowRef[API_KEY].getState().presets.map((preset) => preset.id);
  const storedOrder = JSON.parse(
    windowRef.localStorage.getItem("codexpp.quickModelPresets.v1"),
  ).presets.map((preset) => preset.id);
  assert.deepEqual(domOrder, expected);
  assert.deepEqual(publicOrder, expected);
  assert.deepEqual(storedOrder, expected);

  apply = windowRef.document.querySelector('[data-preset-id="first"] .qmp-preset-apply');
  apply.click();
  assert.equal(windowRef[API_KEY].getState().pendingTarget, null);
});

test("successful drag suppression expires before a later keyboard click", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef);
  seedPresets(windowRef, [{ id: "target" }]);
  await executeEntry();
  sendModelList(windowRef, "models-1", [officialModel]);
  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();

  const original = windowRef.document.querySelector(".qmp-preset-apply");
  original.setPointerCapture = () => {};
  original.dispatchEvent(new windowRef.PointerEvent("pointerdown", {
    bubbles: true,
    button: 0,
    buttons: 1,
    clientX: 10,
    clientY: 10,
    pointerId: 17,
  }));
  original.dispatchEvent(new windowRef.PointerEvent("pointermove", {
    bubbles: true,
    button: 0,
    buttons: 1,
    clientX: 16,
    clientY: 10,
    pointerId: 17,
  }));
  original.dispatchEvent(new windowRef.PointerEvent("pointerup", {
    bubbles: true,
    button: 0,
    buttons: 0,
    clientX: 16,
    clientY: 10,
    pointerId: 17,
  }));
  await new Promise((resolve) => windowRef.setTimeout(resolve, 0));

  const replacement = windowRef.document.querySelector(".qmp-preset-apply");
  assert.notEqual(replacement, original);
  replacement.focus();
  replacement.click();

  assert.equal(windowRef[API_KEY].getState().pendingTarget?.reasoningKey, "ultra");
});

test("render cancels an active preset drag before replacing its captured button", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef);
  windowRef.localStorage.setItem("codexpp.quickModelPresets.v1", JSON.stringify({
    schemaVersion: 1,
    revision: 1,
    nextSequence: 2,
    presets: [{
      id: "preset-ultra",
      name: "1",
      modelKey: "gpt-5.6-sol",
      modelLabel: "5.6 Sol",
      reasoningKey: "ultra",
      reasoningLabel: "Ultra",
      fastEnabled: false,
    }],
  }));
  await executeEntry();
  sendModelList(windowRef, "models-1", [officialModel]);
  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();

  const apply = windowRef.document.querySelector(".qmp-preset-apply");
  apply.setPointerCapture = () => {};
  apply.dispatchEvent(new windowRef.PointerEvent("pointerdown", {
    bubbles: true,
    button: 0,
    buttons: 1,
    clientX: 10,
    clientY: 10,
    pointerId: 9,
  }));
  apply.dispatchEvent(new windowRef.PointerEvent("pointermove", {
    bubbles: true,
    button: 0,
    buttons: 1,
    clientX: 20,
    clientY: 10,
    pointerId: 9,
  }));
  assert.equal(windowRef[API_KEY].getState().interaction, "dragging");

  windowRef.dispatchEvent(new windowRef.StorageEvent("storage", {
    key: "codexpp.quickModelPresets.v1",
  }));

  assert.equal(windowRef[API_KEY].getState().interaction, "idle");
});

test("render schedules panel close after cancelling a drag outside the panel", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef);
  windowRef.localStorage.setItem("codexpp.quickModelPresets.v1", JSON.stringify({
    schemaVersion: 1,
    revision: 1,
    nextSequence: 2,
    presets: [{
      id: "preset-ultra",
      name: "1",
      modelKey: "gpt-5.6-sol",
      modelLabel: "5.6 Sol",
      reasoningKey: "ultra",
      reasoningLabel: "Ultra",
      fastEnabled: false,
    }],
  }));
  await executeEntry();
  sendModelList(windowRef, "models-1", [officialModel]);
  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();

  const root = windowRef.document.querySelector("[data-codexpp-qmp-root]");
  const apply = root.querySelector(".qmp-preset-apply");
  apply.setPointerCapture = () => {};
  apply.dispatchEvent(new windowRef.PointerEvent("pointerdown", {
    bubbles: true,
    button: 0,
    buttons: 1,
    clientX: 10,
    clientY: 10,
    pointerId: 10,
  }));
  apply.dispatchEvent(new windowRef.PointerEvent("pointermove", {
    bubbles: true,
    button: 0,
    buttons: 1,
    clientX: 20,
    clientY: 10,
    pointerId: 10,
  }));
  root.dispatchEvent(new windowRef.PointerEvent("pointerleave"));
  windowRef.dispatchEvent(new windowRef.StorageEvent("storage", {
    key: "codexpp.quickModelPresets.v1",
  }));
  await new Promise((resolve) => windowRef.setTimeout(resolve, 250));

  assert.equal(windowRef[API_KEY].getState().visible, false);
});

test("cross-model preset waits for the official model row before choosing reasoning", async () => {
  const windowRef = installDom();
  const harness = installOfficialMenuHarness(windowRef, {
    modelItems: ["5.6 Sol", "5.6 Terra"],
    reasoningItems: ["Low", "Medium"],
    reasoningKeys: ["low", "medium"],
    applyModelSelection: true,
    modelSelectionDelay: 350,
  });
  windowRef.localStorage.setItem("codexpp.quickModelPresets.v1", JSON.stringify({
    schemaVersion: 1,
    revision: 1,
    nextSequence: 2,
    presets: [{
      id: "preset-terra-medium",
      name: "Terra",
      modelKey: "gpt-5.6-terra",
      modelLabel: "5.6 Terra",
      reasoningKey: "medium",
      reasoningLabel: "Medium",
      fastEnabled: false,
    }],
  }));
  await executeEntry();
  sendModelList(windowRef, "models-1", [
    officialModel,
    {
      ...terraOfficialModel,
      supportedReasoningEfforts: ["low", "medium"].map((reasoningEffort) => ({ reasoningEffort })),
    },
  ]);
  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();

  windowRef.document.querySelector(".qmp-preset-apply").click();
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const state = windowRef[API_KEY].getState();
    if (state.interaction === "idle" && !state.pendingTarget) break;
    await new Promise((resolve) => windowRef.setTimeout(resolve, 100));
  }

  const state = windowRef[API_KEY].getState();
  assert.deepEqual(harness.reasoningOpenedForModels, ["5.6 Terra"]);
  assert.equal(state.snapshot.current.modelKey, "gpt-5.6-terra");
  assert.equal(state.snapshot.current.reasoningKey, "medium");
  assert.equal(state.message, "");
});

test("preset waits for the official Fast row before verifying the saved state", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef, {
    applySpeedSelection: true,
    speedSelectionDelay: 350,
  });
  windowRef.localStorage.setItem("codexpp.quickModelPresets.v1", JSON.stringify({
    schemaVersion: 1,
    revision: 1,
    nextSequence: 2,
    presets: [{
      id: "preset-fast",
      name: "Fast",
      modelKey: "gpt-5.6-sol",
      modelLabel: "5.6 Sol",
      reasoningKey: "low",
      reasoningLabel: "Low",
      fastEnabled: true,
    }],
  }));
  await executeEntry();
  sendModelList(windowRef, "models-1", [officialModel]);
  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();

  windowRef.document.querySelector(".qmp-preset-apply").click();
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const state = windowRef[API_KEY].getState();
    if (state.interaction === "idle" && !state.pendingTarget) break;
    await new Promise((resolve) => windowRef.setTimeout(resolve, 100));
  }

  const state = windowRef[API_KEY].getState();
  assert.equal(state.snapshot.current.fastEnabled, true);
  assert.equal(state.message, "");
});

test("an unpinned preset immediately expands and reveals its pending target", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef, { modelItems: allVisibleModelLabels });
  windowRef.localStorage.setItem("codexpp.quickModelPresets.v1", JSON.stringify({
    schemaVersion: 1,
    revision: 1,
    nextSequence: 2,
    presets: [{
      id: "preset-mini",
      name: "Mini",
      modelKey: "gpt-5.4-mini",
      modelLabel: "5.4 Mini",
      reasoningKey: "low",
      reasoningLabel: "Low",
      fastEnabled: false,
    }],
  }));
  await executeEntry();
  sendModelList(windowRef, "models-1", [
    expandedOfficialModel,
    terraOfficialModel,
    lunaOfficialModel,
    ...legacyOfficialModels,
  ]);
  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();
  assert.equal(windowRef.document.querySelector(".qmp-other-toggle").getAttribute("aria-expanded"), "false");

  windowRef.document.querySelector(".qmp-preset-apply").click();

  assert.equal(windowRef.document.querySelector(".qmp-other-toggle").getAttribute("aria-expanded"), "true");
  assert.equal(
    windowRef.document.querySelector('.qmp-cell[data-model="gpt-5.4-mini"][data-reasoning="low"]').classList.contains("is-pending"),
    true,
  );
});

test("preset waits for the official reasoning selection before closing its menu", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef, {
    reasoningText: "Reasoning Ultra",
    reasoningItems: ["Low", "Ultra"],
    reasoningKeys: ["low", "ultra"],
    reasoningSelectionDelay: 500,
    selectedReasoningKey: "ultra",
    staleReasoningMenu: true,
  });
  windowRef.localStorage.setItem("codexpp.quickModelPresets.v1", JSON.stringify({
    schemaVersion: 1,
    revision: 1,
    nextSequence: 2,
    presets: [{
      id: "preset-low",
      name: "1",
      modelKey: "gpt-5.6-sol",
      modelLabel: "5.6 Sol",
      reasoningKey: "low",
      reasoningLabel: "Low",
      fastEnabled: false,
    }],
  }));
  await executeEntry();
  sendModelList(windowRef, "models-1", [officialModel]);
  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();

  windowRef.document.querySelector(".qmp-preset-apply").click();
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const state = windowRef[API_KEY].getState();
    if (state.interaction === "idle" && !state.pendingTarget) break;
    await new Promise((resolve) => windowRef.setTimeout(resolve, 100));
  }

  const state = windowRef[API_KEY].getState();
  assert.equal(state.snapshot.current.reasoningKey, "low");
  assert.equal(state.message, "");
});

test("runtime reads ultra from the trigger when the reasoning row says extra high", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef, {
    statusText: "5.6 Sol Deep, item 4 of 5",
    reasoningText: "推理强度 极高",
    reasoningItems: ["Low", "Medium", "High", "Extra high", "Ultra"],
    selectedReasoningKey: "ultra",
  });
  await executeEntry();
  sendModelList(windowRef, "models-1", [expandedOfficialModel]);

  const snapshot = await windowRef[API_KEY].resync();

  assert.equal(snapshot.status, "ready", snapshot.message);
  assert.equal(snapshot.current.reasoningKey, "ultra");
});

test("runtime fails closed when the trigger reasoning is missing and the row is ambiguous", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef, {
    reasoningText: "推理强度 极高",
    reasoningItems: ["Low", "Medium", "High", "Extra high", "Ultra"],
    selectedReasoningKey: null,
  });
  await executeEntry();
  sendModelList(windowRef, "models-1", [expandedOfficialModel]);

  const snapshot = await windowRef[API_KEY].resync();

  assert.equal(snapshot.status, "unavailable");
  assert.equal(snapshot.current, null);
});

test("internal pointer activation keeps the hover panel open", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef);
  await executeEntry();
  sendModelList(windowRef, "models-1", [officialModel]);

  windowRef[API_KEY].open();
  const snapshot = await windowRef[API_KEY].resync();

  assert.equal(snapshot.status, "ready", snapshot.message);
  assert.equal(windowRef[API_KEY].getState().visible, true);
});

test("unavailable state keeps the hover panel compact", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef);
  await executeEntry();

  windowRef[API_KEY].open();

  assert.equal(windowRef.document.querySelector("[data-codexpp-qmp-root]").style.width, "360px");
});

test("ready panel uses compact density and distinct unavailable markers", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef);
  await executeEntry();
  sendModelList(windowRef, "models-1", [officialModel]);

  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();

  const root = windowRef.document.querySelector("[data-codexpp-qmp-root]");
  const grid = root.querySelector(".qmp-grid");
  const css = windowRef.document.querySelector("#codexpp-qmp-style").textContent;
  assert.equal(root.style.width, "360px");
  assert.equal(grid.style.getPropertyValue("--qmp-model-column"), "112px");
  assert.equal(grid.style.getPropertyValue("--qmp-reasoning-column"), "68px");
  assert.match(css, /\.qmp-model\{[^}]*height:42px/);
  assert.match(css, /\.qmp-cell\{[^}]*height:42px/);
  assert.match(css, /\.qmp-cell:disabled>span\{[^}]*height:2px/);
});

test("deck typography follows the host family and weight at nine tenths of its size", async () => {
  const windowRef = installDom();
  const harness = installOfficialMenuHarness(windowRef);
  harness.trigger.setAttribute("data-codex-intelligence-trigger", "");
  harness.trigger.style.fontFamily = '"Codex Host", sans-serif';
  harness.trigger.style.fontSize = "16px";
  harness.trigger.style.fontWeight = "520";
  await executeEntry();

  const root = windowRef.document.querySelector("[data-codexpp-qmp-root]");
  let typography = windowRef[API_KEY].getState().typography;
  assert.equal(typography.source, "model-trigger");
  assert.match(typography.fontFamily, /Codex Host/);
  assert.equal(typography.hostFontWeight, 520);
  assert.equal(typography.hostFontSize, 16);
  assert.equal(typography.fontSize, 14.4);
  assert.match(root.style.getPropertyValue("--qmp-host-font-family"), /Codex Host/);
  assert.equal(root.style.getPropertyValue("--qmp-host-font-weight"), "520");
  assert.equal(root.style.getPropertyValue("--qmp-font-size"), "14.4px");

  harness.trigger.style.fontSize = "18px";
  harness.trigger.style.fontWeight = "600";
  windowRef.dispatchEvent(new windowRef.Event("resize"));

  typography = windowRef[API_KEY].getState().typography;
  assert.equal(typography.hostFontWeight, 600);
  assert.equal(typography.fontSize, 16.2);
  assert.equal(root.style.getPropertyValue("--qmp-host-font-weight"), "600");
  assert.equal(root.style.getPropertyValue("--qmp-font-size"), "16.2px");
});

test("Fast activation feedback runs for 620ms and cleans up its presentation state", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef);
  await executeEntry();
  sendModelList(windowRef, "models-1", [officialModel]);
  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();

  const root = windowRef.document.querySelector("[data-codexpp-qmp-root]");
  const css = windowRef.document.querySelector("#codexpp-qmp-style").textContent;
  root.querySelector(".qmp-fast").click();

  assert.equal(root.dataset.fastFeedback, "on");
  assert.match(css, /data-fast-feedback="on"[^}]*\.qmp-fast svg\{animation:qmp-fast-engage 620ms/);
  await new Promise((resolve) => windowRef.setTimeout(resolve, 680));
  assert.equal(root.hasAttribute("data-fast-feedback"), false);
  assert.equal(root.style.getPropertyValue("--qmp-fast-feedback-delay"), "");
});

test("Fast deactivation feedback runs for 420ms and cleans up its presentation state", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef, { speedText: "Speed Fast" });
  await executeEntry();
  sendModelList(windowRef, "models-1", [officialModel]);
  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();

  const root = windowRef.document.querySelector("[data-codexpp-qmp-root]");
  const css = windowRef.document.querySelector("#codexpp-qmp-style").textContent;
  root.querySelector(".qmp-fast").click();

  assert.equal(root.dataset.fastFeedback, "off");
  assert.match(css, /data-fast-feedback="off"[^}]*\.qmp-fast svg\{animation:qmp-fast-disengage 420ms/);
  await new Promise((resolve) => windowRef.setTimeout(resolve, 480));
  assert.equal(root.hasAttribute("data-fast-feedback"), false);
  assert.equal(root.style.getPropertyValue("--qmp-fast-feedback-delay"), "");
});

test("pinned model controls use a restrained accent treatment", async () => {
  const windowRef = installDom();
  await executeEntry();

  const css = windowRef.document.querySelector("#codexpp-qmp-style").textContent;
  assert.match(
    css,
    /\.qmp-pin\[aria-pressed="true"\]\{color:color-mix\(in srgb,var\(--qmp-accent\) 64%,transparent\);background:color-mix\(in srgb,var\(--qmp-accent\) 6%,transparent\)/,
  );
});

test("compact anchored surfaces consume the shared design tokens", async () => {
  const windowRef = installDom();
  await executeEntry();

  const css = windowRef.document.querySelector("#codexpp-qmp-style").textContent;
  assert.match(css, /--qmp-radius-xs:4px;--qmp-radius-sm:6px;--qmp-radius-md:10px/);
  assert.match(css, /--qmp-shadow-popover:0 8px 24px rgb\(0 0 0 \/ 24%\)/);
  assert.match(css, /\[data-codexpp-qmp-root\]\{[^}]*border-radius:var\(--qmp-radius-md\)[^}]*box-shadow:var\(--qmp-shadow-popover\)/);
  assert.match(css, /\[data-codexpp-qmp-preview\],\[data-codexpp-qmp-actions\]\{[^}]*border:1px solid var\(--qmp-border\)[^}]*box-shadow:var\(--qmp-shadow-popover\)/);
  assert.doesNotMatch(css, /0 18px 48px/);
});

test("panel width follows the reasoning matrix without exceeding its density contract", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef, {
    reasoningItems: ["Low", "Medium", "High", "Extra high", "Max", "Ultra"],
  });
  await executeEntry();

  windowRef[API_KEY].open();
  assert.equal(windowRef.document.querySelector("[data-codexpp-qmp-root]").style.width, "360px");

  sendModelList(windowRef, "models-1", [expandedOfficialModel]);
  await windowRef[API_KEY].resync();

  assert.equal(windowRef.document.querySelector("[data-codexpp-qmp-root]").style.width, "522px");
});

test("model name column resizes horizontally and persists after pointer release", async () => {
  const windowRef = installDom();
  installOfficialMenuHarness(windowRef, {
    reasoningItems: ["Low", "Medium", "High", "Extra high", "Max", "Ultra"],
  });
  await executeEntry();
  sendModelList(windowRef, "models-1", [expandedOfficialModel]);
  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();

  let root = windowRef.document.querySelector("[data-codexpp-qmp-root]");
  let handle = root.querySelector(".qmp-model-resizer");
  assert.equal(handle.getAttribute("role"), "separator");
  assert.equal(handle.getAttribute("aria-valuenow"), "112");

  handle.dispatchEvent(new windowRef.PointerEvent("pointerdown", {
    bubbles: true,
    button: 0,
    pointerId: 17,
    clientX: 112,
  }));
  windowRef.dispatchEvent(new windowRef.PointerEvent("pointermove", {
    bubbles: true,
    pointerId: 17,
    clientX: 232,
  }));

  assert.equal(root.querySelector(".qmp-grid").style.getPropertyValue("--qmp-model-column"), "232px");
  assert.equal(windowRef.localStorage.getItem("codexpp.quickModelPresets.v1"), null);

  windowRef.dispatchEvent(new windowRef.PointerEvent("pointerup", {
    bubbles: true,
    pointerId: 17,
    clientX: 232,
  }));

  const stored = JSON.parse(windowRef.localStorage.getItem("codexpp.quickModelPresets.v1"));
  assert.equal(stored.modelColumnWidth, 232);
  assert.equal(windowRef[API_KEY].getState().modelColumnWidth, 232);
  assert.equal(root.style.width, "642px");

  await executeEntry();
  root = windowRef.document.querySelector("[data-codexpp-qmp-root]");
  windowRef[API_KEY].open();
  await windowRef[API_KEY].resync();
  handle = root.querySelector(".qmp-model-resizer");
  assert.equal(root.querySelector(".qmp-grid").style.getPropertyValue("--qmp-model-column"), "232px");
  assert.equal(handle.getAttribute("aria-valuenow"), "232");
});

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
  assert.equal(preset.classList.contains("is-invalid"), false);
  assert.equal(windowRef.document.querySelector(".qmp-presets").contains(
    windowRef.document.querySelector(".qmp-add"),
  ), false);
  assert.match(css, /\.qmp-presets\{[^}]*gap:10px/);
  assert.match(css, /\.qmp-rail\{[^}]*box-sizing:border-box/);
  assert.match(css, /\.qmp-preset\{[^}]*min-width:42px;[^}]*max-width:150px/);
  assert.match(css, /\.qmp-preset\{[^}]*border-radius:var\(--qmp-radius-xs\)/);
  assert.match(css, /\.qmp-preset-apply\{[^}]*border-radius:var\(--qmp-radius-xs\);[^}]*background:transparent/);
  assert.match(css, /\.qmp-preset-apply::after\{[^}]*height:2px/);
  assert.match(css, /\.qmp-preset\.is-active \.qmp-preset-apply::after/);
  assert.match(css, /\.qmp-add::before\{/);
  assert.match(css, /\.qmp-rename\{[^}]*box-sizing:border-box/);
  assert.doesNotMatch(css, /\.qmp-preset\.is-invalid\{[^}]*opacity/);
  assert.match(css, /\.qmp-preset\.is-invalid \.qmp-preset-apply\{[^}]*color:/);
  assert.doesNotMatch(css, /\.qmp-more/);
});

test("panel colors follow Codex theme tokens instead of the OS color scheme", async () => {
  const windowRef = installDom();
  await executeEntry();

  const css = windowRef.document.querySelector("#codexpp-qmp-style").textContent;
  assert.match(css, /--color-background-elevated-primary-opaque/);
  assert.match(css, /--color-text-foreground/);
  assert.match(css, /--color-token-description-foreground/);
  assert.match(css, /--border-default/);
  assert.doesNotMatch(css, /prefers-color-scheme/);
});
