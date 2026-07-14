import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { JSDOM } from "jsdom";

const CAPTURE_MODULE_URL = new URL(
  "../scripts/capture-live-fixtures.mjs",
  import.meta.url,
);

async function captureModule() {
  return import(CAPTURE_MODULE_URL.href);
}

async function fixture(name) {
  return readFile(
    new URL(`fixtures/codex-26.707.61608/${name}`, import.meta.url),
    "utf8",
  );
}

async function evaluateFixture(html, action, payload = {}) {
  const { buildRuntimeExpression } = await captureModule();
  const dom = new JSDOM(`<!doctype html><body>${html}</body>`, {
    runScripts: "outside-only",
  });
  dom.window.HTMLElement.prototype.getBoundingClientRect = () => ({
    width: 100,
    height: 20,
  });
  try {
    return dom.window.eval(buildRuntimeExpression(action, payload));
  } finally {
    dom.window.close();
  }
}

test("sanitizer preserves only semantic attributes and removes private content", async () => {
  const { SAFE_ATTRIBUTES, sanitizeHtmlFragment } = await captureModule();
  const uuid = "123e4567-e89b-42d3-a456-426614174000";
  const html = `
    <div id="radix-${uuid}" data-testid="model-picker-root" data-model="gpt-5.6-sol">
      arbitrary unpublished prompt text
      <div role="menu">
        <button role="menuitemradio" aria-checked="true" data-value="xhigh"
          aria-label="Model /Users/example-user/secret.txt ${uuid}" title="private title">
          5.6 Sol - Extra high
        </button>
        <div role="menuitem">5.6 Terra</div>
        <div role="option">Extra high</div>
        <div role="menuitem">~/private.txt</div>
        <div role="menuitem">/opt/acme/secret.md</div>
        <div role="menuitem">/Users/example-user/My Secret.txt</div>
        <div role="menuitem">~/My Secret.txt</div>
        <div role="menuitem">C:\\Acme\\secret.txt</div>
        <div role="menuitem">C:\\Acme\\My Secret.txt</div>
        <div role="menuitem">\\\\server\\share\\secret.txt</div>
        <div role="menuitem">\\\\server\\share\\My Secret.txt</div>
        <div role="menuitem">5.6 Terra<section>nested unpublished user text</section></div>
        <div role="menuitem"><div><span>Nested official label</span></div></div>
      </div>
      <article data-message-author-role="user" aria-label="private prompt label">
        <button role="menuitem">private prompt /Users/example-user/private.md</button>
      </article>
      <span data-task-title="true">private task title</span>
    </div>
  `;

  const sanitized = sanitizeHtmlFragment(html);

  assert.deepEqual(
    [...SAFE_ATTRIBUTES],
    [
      "role",
      "aria-label",
      "aria-checked",
      "aria-selected",
      "aria-haspopup",
      "aria-expanded",
      "aria-disabled",
      "data-state",
      "data-reasoning-slider",
      "data-model",
      "data-value",
      "data-key",
      "disabled",
      "type",
    ],
  );
  assert.match(sanitized, /data-model="gpt-5\.6-sol"/);
  assert.match(sanitized, /role="menuitemradio"/);
  assert.match(sanitized, /aria-checked="true"/);
  assert.match(sanitized, /data-value="xhigh"/);
  assert.match(sanitized, /5\.6 Sol - Extra high/);
  assert.match(sanitized, /5\.6 Terra/);
  assert.match(sanitized, /Extra high/);
  assert.match(sanitized, /Nested official label/);
  assert.match(sanitized, /\[REDACTED_PATH\]/);
  assert.match(sanitized, /\[REDACTED_ID\]/);
  assert.doesNotMatch(sanitized, /id=|data-testid|data-message-author-role|data-task-title|title=/);
  assert.doesNotMatch(
    sanitized,
    /unpublished prompt|unpublished user|private prompt|private task title|private\.txt|secret\.md|secret\.txt|123e4567|example-user|Acme|server|share/,
  );

  const sanitizedDom = new JSDOM(`<!doctype html><body>${sanitized}</body>`);
  try {
    assert.equal(sanitizedDom.window.document.querySelector("article")?.textContent, "");
  } finally {
    sanitizedDom.window.close();
  }
});

test("sanitizer rejects private text owned by a plain nested container", async () => {
  const { sanitizeHtmlFragment } = await captureModule();

  const sanitized = sanitizeHtmlFragment(
    '<div role="menuitem"><div>private task title</div></div>',
  );

  assert.doesNotMatch(sanitized, /private task title/);
});

test("trigger scoring follows section 5.1 and rejects a top-score tie", async () => {
  const { chooseTriggerCandidate, scoreTriggerCandidate } = await captureModule();
  const options = {
    modelLabels: ["5.6 Sol"],
    reasoningLabels: ["Extra high"],
  };
  const official = {
    tag: "button",
    role: "button",
    ariaHasPopup: "menu",
    accessibleText: "5.6 Sol Extra high",
    insideComposer: true,
    hasChevron: true,
    excluded: false,
  };

  assert.equal(scoreTriggerCandidate(official, options), 220);
  assert.equal(
    scoreTriggerCandidate(
      { ...official, accessibleText: "Send", excluded: true },
      options,
    ),
    -70,
  );

  const choice = chooseTriggerCandidate(
    [official, { ...official, accessibleText: "Attachment", excluded: true }],
    options,
  );
  assert.equal(choice.status, "ready");
  assert.equal(choice.candidate.accessibleText, official.accessibleText);

  const ambiguous = chooseTriggerCandidate(
    [
      official,
      {
        ...official,
        accessibleText: "5.6 Sol Extra high /Users/example-user/private.md",
      },
    ],
    options,
  );
  assert.equal(ambiguous.status, "unavailable");
  assert.equal(ambiguous.code, "trigger-ambiguous");
  assert.equal(ambiguous.candidates.length, 2);
  assert.doesNotMatch(JSON.stringify(ambiguous), /example-user|private\.md/);
});

test("evidence is blocked when either capability graph is unproven", async () => {
  const { buildEvidence } = await captureModule();
  const evidence = buildEvidence({
    appVersion: "26.707.61608",
    url: "app://-/index.html",
    triggerCandidateCount: 1,
    catalogSource: "power-slider",
    reasoningGraphReadWithoutMutation: false,
    fastCapabilitySource: "unknown",
    fastGraphReadWithoutMutation: false,
    selectionProofAvailable: true,
    selectionMutated: false,
    capturedAt: "2026-07-13T03:00:00.000Z",
  });

  assert.equal(evidence.status, "blocked");
  assert.equal(evidence.reasoningGraphReadWithoutMutation, false);
  assert.equal(evidence.fastCapabilitySource, "unknown");
  assert.equal(evidence.fastGraphReadWithoutMutation, false);
  assert.deepEqual(evidence.blockedReasons, [
    "complete reasoning graph is not exposed without changing the official selection",
    "per-model Fast support is not exposed without changing the official selection",
  ]);
});

test("pointer activation dispatches the official trigger event sequence", async () => {
  const { dispatchPointerActivation } = await captureModule();
  const events = [];
  class SyntheticEvent {
    constructor(type, init) {
      this.type = type;
      Object.assign(this, init);
    }
  }
  const windowRef = {
    PointerEvent: SyntheticEvent,
    MouseEvent: SyntheticEvent,
  };
  const target = {
    dispatchEvent(event) {
      events.push(event);
      return true;
    },
  };

  dispatchPointerActivation(target, windowRef);

  assert.deepEqual(
    events.map(({ type, button, buttons, pointerType, isPrimary, detail }) => ({
      type,
      button,
      buttons,
      pointerType,
      isPrimary,
      detail,
    })),
    [
      {
        type: "pointerdown",
        button: 0,
        buttons: 1,
        pointerType: "mouse",
        isPrimary: true,
        detail: undefined,
      },
      {
        type: "pointerup",
        button: 0,
        buttons: 0,
        pointerType: "mouse",
        isPrimary: true,
        detail: undefined,
      },
      {
        type: "click",
        button: 0,
        buttons: 0,
        pointerType: undefined,
        isPrimary: undefined,
        detail: 1,
      },
    ],
  );
  assert.ok(events.every((event) => event.bubbles && event.cancelable && event.composed));
});

test("navigation labels accept official value suffixes but keep word boundaries", async () => {
  const { matchesNavigationLabel } = await captureModule();

  assert.equal(matchesNavigationLabel("模型 5.6 Sol", ["Model", "模型"]), true);
  assert.equal(
    matchesNavigationLabel("推理强度 轻度", ["Reasoning", "推理强度"]),
    true,
  );
  assert.equal(matchesNavigationLabel("速度 标准", ["Speed", "速度"]), true);
  assert.equal(matchesNavigationLabel("模型化工具", ["Model", "模型"]), false);
  assert.equal(matchesNavigationLabel("选择模型", ["Model", "模型"]), false);
});

test("official selection comes only from the three parent rows and Fast checkbox", async () => {
  const { extractOfficialSelection, hashOfficialSelection } = await captureModule();
  const facts = [
    {
      role: "menuitem",
      ariaLabel: "模型 5.6 Sol",
      ariaHasPopup: "menu",
      ariaExpanded: "false",
    },
    {
      role: "menuitem",
      ariaLabel: "推理强度 轻度",
      ariaHasPopup: "menu",
      ariaExpanded: "false",
    },
    {
      role: "menuitem",
      ariaLabel: "速度 标准",
      ariaHasPopup: "menu",
      ariaExpanded: "false",
    },
    {
      role: "menuitemcheckbox",
      ariaLabel: "启用快速模式",
      ariaChecked: "false",
    },
    { role: "menuitem", text: "5.6 Terra" },
    { role: "menuitem", text: "极高" },
    { role: "menuitem", text: "快速" },
  ];

  const selection = extractOfficialSelection(facts);
  assert.deepEqual(selection, {
    status: "ready",
    value: {
      model: "5.6 Sol",
      reasoning: "轻度",
      speed: "标准",
      fast: false,
    },
    missing: [],
  });

  const hashes = [
    selection.value,
    { ...selection.value, model: "5.6 Terra" },
    { ...selection.value, reasoning: "极高" },
    { ...selection.value, speed: "快速" },
    { ...selection.value, fast: true },
  ].map(hashOfficialSelection);
  assert.equal(new Set(hashes).size, hashes.length);

  const incomplete = extractOfficialSelection(
    facts.filter((fact) => fact.ariaLabel !== "速度 标准"),
  );
  assert.equal(incomplete.status, "unavailable");
  assert.equal(incomplete.value, null);
  assert.deepEqual(incomplete.missing, ["speed"]);

  const duplicateParent = extractOfficialSelection([facts[0], ...facts]);
  assert.equal(duplicateParent.status, "unavailable");
  assert.ok(duplicateParent.missing.includes("model"));
});

test("section navigation activates only one structural parent and never a choice", async () => {
  const {
    activateExplicitAdvancedCandidate,
    activateParentNavigationCandidate,
  } = await captureModule();
  const counts = new Map();
  const candidate = (id, semantics) => ({
    ...semantics,
    element: {
      click() {
        const current = counts.get(id) || { click: 0, activation: 0 };
        current.click += 1;
        counts.set(id, current);
      },
      dispatchEvent() {
        const current = counts.get(id) || { click: 0, activation: 0 };
        current.activation += 1;
        counts.set(id, current);
      },
    },
  });
  const choiceIds = ["model-choice", "reasoning-choice", "speed-choice"];
  const candidates = [
    candidate("model-parent", {
      role: "menuitem",
      ariaLabel: "模型 5.6 Sol",
      ariaHasPopup: "menu",
      ariaExpanded: "false",
    }),
    candidate("model-choice", { role: "menuitem", ariaLabel: "模型 5.6 Terra" }),
    candidate("reasoning-choice", { role: "menuitem", ariaLabel: "推理强度 极高" }),
    candidate("speed-choice", { role: "menuitem", ariaLabel: "速度 快速" }),
  ];

  assert.deepEqual(
    activateParentNavigationCandidate(candidates, ["Model", "模型"]),
    { clicked: true },
  );
  assert.equal(counts.get("model-parent")?.click, 1);
  for (const id of choiceIds) {
    assert.deepEqual(counts.get(id) || { click: 0, activation: 0 }, {
      click: 0,
      activation: 0,
    });
  }

  assert.deepEqual(
    activateParentNavigationCandidate(candidates.slice(1), ["Model", "模型"]),
    { clicked: false },
  );
  assert.deepEqual(
    activateExplicitAdvancedCandidate([
      candidate("advanced-choice", { role: "menuitem", ariaLabel: "Advanced" }),
      candidate("advanced-parent", {
        role: "menuitem",
        ariaLabel: "显示高级模式选项",
        ariaExpanded: "false",
      }),
    ]),
    { clicked: false },
  );
  assert.equal(counts.get("advanced-parent")?.click, undefined);
  assert.deepEqual(
    activateExplicitAdvancedCandidate([
      candidate("advanced-parent", {
        role: "menuitem",
        ariaLabel: "显示高级模式选项",
        ariaHasPopup: "menu",
        ariaExpanded: "false",
      }),
    ]),
    { clicked: true },
  );
  assert.equal(counts.get("advanced-parent")?.click, 1);
  assert.deepEqual(counts.get("advanced-choice") || { click: 0, activation: 0 }, {
    click: 0,
    activation: 0,
  });
});

test("runtime navigation rejects duplicate parents across visible menu roots", async () => {
  const cases = [
    { section: "model", label: "模型 5.6 Sol" },
    { section: "reasoning", label: "推理强度 轻度" },
    { section: "speed", label: "速度 标准" },
    { section: "model", label: "显示高级模式选项" },
  ];

  for (const { section, label } of cases) {
    const html = ["first", "second"]
      .map(
        (id) => `
          <div role="menu" data-state="open">
            <button id="${id}" role="menuitem" aria-label="${label}"
              aria-haspopup="menu" aria-expanded="false">${label}</button>
          </div>
        `,
      )
      .join("");
    const { buildRuntimeExpression } = await captureModule();
    const dom = new JSDOM(`<!doctype html><body>${html}</body>`, {
      runScripts: "outside-only",
    });
    dom.window.HTMLElement.prototype.getBoundingClientRect = () => ({
      width: 100,
      height: 20,
    });
    let activations = 0;
    for (const element of dom.window.document.querySelectorAll("button")) {
      for (const event of ["pointerdown", "pointerup", "click"]) {
        element.addEventListener(event, () => {
          activations += 1;
        });
      }
    }

    try {
      const result = dom.window.eval(
        buildRuntimeExpression("navigate-section", { section }),
      );
      assert.equal(result.clicked, false, label);
      assert.equal(result.stage, "unavailable", label);
      assert.equal(activations, 0, label);
    } finally {
      dom.window.close();
    }
  }
});

test("runtime facts classify an incomplete main menu by structure", async () => {
  const html = `
    <div role="menu" data-state="open">
      <div role="menuitem" aria-label="强度">强度</div>
      <div role="menuitem" aria-label="重置">重置</div>
      <div role="menuitem" aria-label="模型 5.6 Sol"
        aria-haspopup="menu" aria-expanded="false">模型 5.6 Sol</div>
      <div role="menuitemcheckbox" aria-label="启用快速模式"
        aria-checked="false">快速模式</div>
    </div>
    <div role="menu" data-state="open">
      <div role="menuitem">5.6 Sol</div>
      <div role="menuitem">5.6 Terra</div>
    </div>
  `;
  const facts = await evaluateFixture(html, "menu-facts");
  const mainFacts = facts.filter((fact) => ["强度", "重置"].includes(fact.ariaLabel));
  const submenuFacts = facts.filter((fact) => ["5.6 Sol", "5.6 Terra"].includes(fact.text));

  assert.ok(mainFacts.length > 0);
  assert.ok(mainFacts.every((fact) => fact.menuScope === "main"));
  assert.ok(submenuFacts.length > 0);
  assert.ok(submenuFacts.every((fact) => fact.menuScope === "submenu"));

  const { analyzeCapabilityEvidence } = await captureModule();
  const result = analyzeCapabilityEvidence({
    power: { facts: [] },
    model: { facts },
    reasoning: { facts: [] },
    speed: { facts: [] },
  });
  assert.equal(result.diagnostics.modelChoiceCount, 2);
});

test("runtime expression serializes the shared scorer without model-name constants", async () => {
  const { buildRuntimeExpression } = await captureModule();
  const expression = buildRuntimeExpression("inspect-trigger", {});

  assert.match(expression, /function scoreTriggerCandidate/);
  assert.doesNotMatch(expression, /\b(?:sol|terra|luna)\b/i);
});

test("committed fixtures and evidence agree on dynamic blocked capabilities", async () => {
  const { analyzeCapabilityEvidence } = await captureModule();
  const [powerHtml, modelHtml, reasoningHtml, speedHtml, evidenceText] = await Promise.all([
    fixture("power-view.html"),
    fixture("model-menu.html"),
    fixture("reasoning-menu.html"),
    fixture("speed-menu.html"),
    fixture("evidence.json"),
  ]);
  const captures = {
    power: { facts: await evaluateFixture(powerHtml, "menu-facts") },
    model: { facts: await evaluateFixture(modelHtml, "menu-facts") },
    reasoning: { facts: await evaluateFixture(reasoningHtml, "menu-facts") },
    speed: { facts: await evaluateFixture(speedHtml, "menu-facts") },
  };

  const evidence = JSON.parse(evidenceText);
  const result = analyzeCapabilityEvidence(captures);
  assert.equal(result.catalogSource, "unknown");
  assert.equal(result.reasoningGraphReadWithoutMutation, false);
  assert.equal(result.fastCapabilitySource, "unknown");
  assert.equal(result.fastGraphReadWithoutMutation, false);

  const modelDom = new JSDOM(`<!doctype html><body>${modelHtml}</body>`);
  try {
    const roots = [...modelDom.window.document.querySelectorAll('[role="menu"]')];
    const submenuRoots = roots.filter(
      (root) =>
        !root.querySelector(
          '[role="menuitem"][aria-haspopup="menu"][aria-expanded]',
        ),
    );
    assert.equal(submenuRoots.length, 1);
    const bareChoices = [
      ...submenuRoots[0].querySelectorAll('[role="menuitem"]'),
    ].filter(
      (item) =>
        !item.hasAttribute("aria-haspopup") &&
        !item.hasAttribute("aria-checked") &&
        !item.hasAttribute("aria-selected"),
    );
    assert.ok(bareChoices.length > 0);
    assert.equal(result.diagnostics.modelChoiceCount, bareChoices.length);
    assert.equal(result.diagnostics.modelLabelCount, bareChoices.length);
    assert.equal(evidence.diagnostics.modelChoiceCount, bareChoices.length);
    assert.equal(evidence.diagnostics.modelLabelCount, bareChoices.length);
    const fastControls = [
      ...modelDom.window.document.querySelectorAll('[role="menuitemcheckbox"]'),
    ];
    assert.ok(fastControls.every((control) => !submenuRoots[0].contains(control)));
  } finally {
    modelDom.window.close();
  }

  assert.equal(evidence.status, "blocked");
  assert.equal(evidence.catalogSource, "unknown");
  assert.equal(evidence.fastCapabilitySource, "unknown");
  assert.deepEqual(evidence.captureFailures, []);
});

test("evidence is blocked when the four-field selection proof is unavailable", async () => {
  const { buildEvidence } = await captureModule();
  const evidence = buildEvidence({
    triggerCandidateCount: 1,
    reasoningGraphReadWithoutMutation: false,
    fastGraphReadWithoutMutation: false,
    selectionProofAvailable: false,
    selectionMutated: null,
  });

  assert.equal(evidence.status, "blocked");
  assert.ok(
    evidence.blockedReasons.includes(
      "the official model, reasoning, speed, and Fast selection could not be read completely",
    ),
  );
  assert.ok(
    !evidence.blockedReasons.includes("the official selection changed during capture"),
  );
});

test("evidence status cannot be overridden by caller input", async () => {
  const { buildEvidence } = await captureModule();
  const evidence = buildEvidence({
    status: "ready",
    triggerCandidateCount: 0,
    reasoningGraphReadWithoutMutation: false,
    fastGraphReadWithoutMutation: false,
    selectionProofAvailable: false,
  });

  assert.equal(evidence.status, "blocked");
  assert.ok(evidence.blockedReasons.length >= 4);
});

test("capability evidence keeps 5.4 distinct from 5.4 Mini", async () => {
  const { analyzeCapabilityEvidence } = await captureModule();
  const result = analyzeCapabilityEvidence({
    model: {
      facts: ["5.4", "5.4 Mini"].map((text) => ({
        menuScope: "submenu",
        role: "menuitem",
        text,
      })),
    },
    power: {
      facts: [
        {
          menuScope: "main",
          role: "radio",
          text: "5.4 Mini High",
          dataModel: "gpt-5.4-mini",
          dataValue: "high",
          dataReasoningSlider: "true",
        },
        {
          menuScope: "main",
          role: "button",
          text: "5.4 Mini Fast",
          dataModel: "gpt-5.4-mini",
          dataValue: "priority",
        },
      ],
    },
    reasoning: { facts: [] },
    speed: { facts: [] },
  });

  assert.equal(result.reasoningGraphReadWithoutMutation, false);
  assert.equal(result.catalogSource, "unknown");
  assert.equal(result.fastGraphReadWithoutMutation, false);
  assert.equal(result.fastCapabilitySource, "unknown");
  assert.equal(result.diagnostics.combinedModelCoverage, 1);
  assert.equal(result.diagnostics.perModelFastEvidenceCount, 1);
});

test("reasoning evidence requires every exposed submenu identity in the power graph", async () => {
  const { analyzeCapabilityEvidence } = await captureModule();
  const result = analyzeCapabilityEvidence({
    model: {
      facts: [
        {
          menuScope: "submenu",
          role: "menuitem",
          text: "5.4",
        },
      ],
    },
    power: {
      facts: [
        {
          menuScope: "main",
          role: "radio",
          text: "5.4 High",
          dataModel: "gpt-5.4",
          dataValue: "high",
          dataReasoningSlider: "true",
        },
      ],
    },
    reasoning: {
      facts: [
        {
          menuScope: "submenu",
          role: "menuitem",
          text: "Low",
          dataValue: "low",
        },
        {
          menuScope: "submenu",
          role: "menuitem",
          text: "High",
          dataValue: "high",
        },
      ],
    },
    speed: { facts: [] },
  });

  assert.equal(result.reasoningGraphReadWithoutMutation, false);
});
