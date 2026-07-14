import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";

const APP_VERSION = "26.707.61608";
const FIXTURE_NAME = `codex-${APP_VERSION}`;
const SCRIPT_PATH = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(SCRIPT_PATH), "..");
const FIXTURE_ROOT = path.join(REPO_ROOT, "tests", "fixtures", FIXTURE_NAME);

export const SAFE_ATTRIBUTES = new Set([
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
]);

const REASONING_LABELS = [
  "None",
  "Minimal",
  "Low",
  "Medium",
  "High",
  "Extra high",
  "Max",
  "Ultra",
  "轻度",
  "中",
  "高",
  "极高",
  "最大",
  "最高",
  "超高",
];

const PRIVATE_SUBTREE_SELECTORS = [
  "article",
  "textarea",
  "input",
  "[contenteditable]",
  "[data-message-author-role]",
  "[data-task-title]",
  "[data-thread-title]",
  '[data-testid*="conversation"]',
  '[data-testid*="thread"]',
  '[data-testid*="history"]',
];

const UI_TEXT_TAGS = new Set(["BUTTON", "OPTION"]);
const TEXT_BEARING_PRESENTATIONAL_TAGS = new Set(["EM", "SMALL", "SPAN", "STRONG"]);
const PRESENTATIONAL_UI_TEXT_TAGS = new Set([
  "DIV",
  ...TEXT_BEARING_PRESENTATIONAL_TAGS,
]);
const UI_TEXT_ROLES = new Set([
  "button",
  "checkbox",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "radio",
  "slider",
  "status",
  "switch",
  "tab",
]);

const BLOCKED_REASONS = Object.freeze({
  reasoning:
    "complete reasoning graph is not exposed without changing the official selection",
  fast: "per-model Fast support is not exposed without changing the official selection",
  selection:
    "the official model, reasoning, speed, and Fast selection could not be read completely",
  mutation: "the official selection changed during capture",
  trigger: "the official model trigger could not be identified unambiguously",
});

function normalizeSpace(value) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

export function sanitizeText(value) {
  return normalizeSpace(value)
    .replace(
      /(^|[\s([{"'=])(?:file:\/\/\/|~(?:[A-Za-z0-9._-]+)?[\\/]|\/(?!\/))[^<>"'\r\n]*\.[A-Za-z0-9]{1,16}(?=$|[\s,;)\]}])/giu,
      "$1[REDACTED_PATH]",
    )
    .replace(
      /(^|[\s([{"'=])(?:[A-Za-z]:[\\/]|(?:\\\\|\/\/)[^\\/\s<>"']+[\\/])[^<>"'\r\n]*\.[A-Za-z0-9]{1,16}(?=$|[\s,;)\]}])/giu,
      "$1[REDACTED_PATH]",
    )
    .replace(/\bfile:\/\/\/[^\s<>"']+/giu, "[REDACTED_PATH]")
    .replace(
      /(^|[\s([{"'=])(?:\\\\|\/\/)[^\\/\s<>"']+[\\/][^\s<>"']+/gu,
      "$1[REDACTED_PATH]",
    )
    .replace(
      /(^|[\s([{"'=])[A-Za-z]:[\\/][^\s<>"']+/gu,
      "$1[REDACTED_PATH]",
    )
    .replace(
      /(^|[\s([{"'=])~(?:[A-Za-z0-9._-]+)?[\\/][^\s<>"']+/gu,
      "$1[REDACTED_PATH]",
    )
    .replace(
      /(^|[\s([{"'=])\/(?!\/)[^\s<>"']+/gu,
      "$1[REDACTED_PATH]",
    )
    .replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/gu, "[REDACTED_EMAIL]")
    .replace(
      /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/giu,
      "[REDACTED_ID]",
    )
    .replace(/\b(?:[0-9a-f]{20,}|[A-Za-z0-9_-]{32,})\b/gu, "[REDACTED_ID]")
    .slice(0, 240);
}

function isPrivateSubtree(element) {
  return PRIVATE_SUBTREE_SELECTORS.some((selector) => element.matches(selector));
}

function allowsUiText(element) {
  return (
    UI_TEXT_TAGS.has(element.tagName) ||
    UI_TEXT_ROLES.has(element.getAttribute("role") || "")
  );
}

function sanitizeElement(element, documentRef, inheritedUiText = false) {
  if (["SCRIPT", "STYLE", "TEMPLATE"].includes(element.tagName)) {
    element.remove();
    return;
  }

  const redactSubtree = isPrivateSubtree(element);
  if (redactSubtree) {
    for (const attribute of [...element.attributes]) {
      element.removeAttribute(attribute.name);
    }
    element.replaceChildren();
    return;
  }

  for (const attribute of [...element.attributes]) {
    if (!SAFE_ATTRIBUTES.has(attribute.name)) {
      element.removeAttribute(attribute.name);
      continue;
    }
    element.setAttribute(attribute.name, sanitizeText(attribute.value));
  }

  const semanticUiText = allowsUiText(element);
  const presentationalUiText =
    inheritedUiText && PRESENTATIONAL_UI_TEXT_TAGS.has(element.tagName);
  const ownTextAllowed =
    semanticUiText ||
    (presentationalUiText && TEXT_BEARING_PRESENTATIONAL_TAGS.has(element.tagName));
  const descendantUiTextAllowed =
    (semanticUiText || presentationalUiText) &&
    (UI_TEXT_TAGS.has(element.tagName) || PRESENTATIONAL_UI_TEXT_TAGS.has(element.tagName));
  for (const child of [...element.childNodes]) {
    if (child.nodeType === documentRef.COMMENT_NODE) {
      child.remove();
    } else if (child.nodeType === documentRef.TEXT_NODE) {
      child.textContent = ownTextAllowed ? sanitizeText(child.textContent) : "";
    } else if (child.nodeType === documentRef.ELEMENT_NODE) {
      sanitizeElement(child, documentRef, descendantUiTextAllowed);
    }
  }
}

export function sanitizeHtmlFragment(html) {
  const dom = new JSDOM(`<!doctype html><body>${String(html ?? "")}</body>`);
  try {
    for (const element of [...dom.window.document.body.children]) {
      sanitizeElement(element, dom.window.document);
    }
    return dom.window.document.body.innerHTML.trim();
  } finally {
    dom.window.close();
  }
}

function includesLabel(text, labels) {
  const normalized = normalizeSpace(text).toLocaleLowerCase();
  return labels.some((label) => normalized.includes(normalizeSpace(label).toLocaleLowerCase()));
}

export function scoreTriggerCandidate(
  candidate,
  { modelLabels = [], reasoningLabels = [] } = {},
) {
  const contains = (value, labels) => {
    const text = String(value ?? "").replace(/\s+/g, " ").trim().toLocaleLowerCase();
    return labels.some((label) =>
      text.includes(String(label).replace(/\s+/g, " ").trim().toLocaleLowerCase()),
    );
  };
  let score = 0;
  if (candidate.ariaHasPopup === "menu") score += 100;
  if (contains(candidate.accessibleText, modelLabels)) score += 60;
  if (contains(candidate.accessibleText, reasoningLabels)) score += 30;
  if (candidate.insideComposer) score += 20;
  if (candidate.hasChevron) score += 10;
  if (candidate.excluded) score -= 200;
  return score;
}

function candidateDiagnostic(candidate, score) {
  return {
    tag: String(candidate.tag || "").toLocaleLowerCase(),
    role: String(candidate.role || ""),
    ariaHasPopup: String(candidate.ariaHasPopup || ""),
    sanitizedText: sanitizeText(candidate.accessibleText),
    score,
  };
}

export function chooseTriggerCandidate(candidates, options = {}) {
  const scored = candidates.map((candidate) => ({
    candidate,
    score: scoreTriggerCandidate(candidate, options),
  }));
  const eligible = scored.filter(({ score }) => score >= 100);
  const topScore = Math.max(...eligible.map(({ score }) => score), -Infinity);
  const winners = eligible.filter(({ score }) => score === topScore);

  if (winners.length === 1) {
    return {
      status: "ready",
      candidate: winners[0].candidate,
      score: winners[0].score,
      candidateCount: 1,
    };
  }

  return {
    status: "unavailable",
    code: winners.length === 0 ? "trigger-not-found" : "trigger-ambiguous",
    candidates: (winners.length > 0 ? winners : eligible).map(({ candidate, score }) =>
      candidateDiagnostic(candidate, score),
    ),
    candidateCount: winners.length,
  };
}

export function buildEvidence(input) {
  const blockedReasons = [];
  if (input.triggerCandidateCount !== 1) blockedReasons.push(BLOCKED_REASONS.trigger);
  if (input.reasoningGraphReadWithoutMutation !== true) {
    blockedReasons.push(BLOCKED_REASONS.reasoning);
  }
  if (input.fastGraphReadWithoutMutation !== true) {
    blockedReasons.push(BLOCKED_REASONS.fast);
  }
  if (input.selectionProofAvailable !== true) {
    blockedReasons.push(BLOCKED_REASONS.selection);
  } else if (input.selectionMutated !== false) {
    blockedReasons.push(BLOCKED_REASONS.mutation);
  }

  return {
    ...input,
    status: blockedReasons.length === 0 ? "ready" : "blocked",
    blockedReasons,
  };
}

export function dispatchPointerActivation(
  target,
  windowRef = target?.ownerDocument?.defaultView,
) {
  const pointer = {
    bubbles: true,
    cancelable: true,
    composed: true,
    button: 0,
    pointerType: "mouse",
    isPrimary: true,
  };
  target.dispatchEvent(
    new windowRef.PointerEvent("pointerdown", { ...pointer, buttons: 1 }),
  );
  target.dispatchEvent(
    new windowRef.PointerEvent("pointerup", { ...pointer, buttons: 0 }),
  );
  target.dispatchEvent(
    new windowRef.MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      composed: true,
      button: 0,
      buttons: 0,
      detail: 1,
    }),
  );
}

export function matchesNavigationLabel(value, names) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim().toLocaleLowerCase();
  return names.some((name) => {
    const prefix = String(name).replace(/\s+/g, " ").trim().toLocaleLowerCase();
    return text === prefix || text.startsWith(`${prefix} `);
  });
}

export function activateParentNavigationCandidate(
  candidates,
  names,
  labelMatcher = matchesNavigationLabel,
) {
  const matches = candidates.filter(
    (candidate) =>
      ["button", "menuitem"].includes(candidate.role) &&
      candidate.ariaHasPopup === "menu" &&
      candidate.ariaExpanded !== null &&
      candidate.ariaExpanded !== undefined &&
      labelMatcher(candidate.ariaLabel, names),
  );
  if (matches.length !== 1) return { clicked: false };
  matches[0].element.click();
  return { clicked: true };
}

export function activateExplicitAdvancedCandidate(candidates) {
  const labels = new Set([
    "Advanced",
    "Show advanced mode options",
    "高级",
    "显示高级模式选项",
  ]);
  const matches = candidates.filter(
    (candidate) =>
      ["button", "menuitem"].includes(candidate.role) &&
      candidate.ariaHasPopup === "menu" &&
      candidate.ariaExpanded !== null &&
      candidate.ariaExpanded !== undefined &&
      labels.has(candidate.ariaLabel),
  );
  if (matches.length !== 1) return { clicked: false };
  matches[0].element.click();
  return { clicked: true };
}

export function extractOfficialSelection(facts) {
  const definitions = {
    model: ["Model", "模型"],
    reasoning: ["Reasoning effort", "Reasoning level", "Reasoning", "推理强度"],
    speed: ["Speed", "速度"],
  };
  const value = {};
  const missing = [];

  for (const [field, prefixes] of Object.entries(definitions)) {
    const matches = facts.flatMap((fact) => {
      if (
        !["button", "menuitem"].includes(fact.role) ||
        fact.ariaHasPopup !== "menu" ||
        fact.ariaExpanded === null ||
        fact.ariaExpanded === undefined
      ) {
        return [];
      }
      const label = String(fact.ariaLabel ?? "").replace(/\s+/g, " ").trim();
      const prefix = [...prefixes]
        .sort((left, right) => right.length - left.length)
        .find((candidate) => label.toLocaleLowerCase().startsWith(`${candidate.toLocaleLowerCase()} `));
      return prefix ? [label.slice(prefix.length).trim()] : [];
    });
    if (matches.length === 1 && matches[0]) value[field] = matches[0];
    else missing.push(field);
  }

  const fastFacts = facts.filter((fact) => {
    const label = String(fact.ariaLabel ?? "").replace(/\s+/g, " ").trim();
    return (
      fact.role === "menuitemcheckbox" &&
      ["true", "false"].includes(fact.ariaChecked) &&
      (/(?:^| )fast(?: mode)?$/iu.test(label) || /快速模式/u.test(label))
    );
  });
  if (fastFacts.length === 1) value.fast = fastFacts[0].ariaChecked === "true";
  else missing.push("fast");

  return missing.length === 0
    ? { status: "ready", value, missing }
    : { status: "unavailable", value: null, missing };
}

export function hashOfficialSelection(selection) {
  return createHash("sha256").update(JSON.stringify(selection)).digest("hex");
}

function pageAction(
  action,
  payload,
  activatePointer,
  matchesSectionLabel,
  scoreCandidate,
  activateParentNavigation,
  activateAdvanced,
  extractSelection,
) {
  const reasoningLabels = [
    "none",
    "minimal",
    "low",
    "medium",
    "high",
    "extra high",
    "max",
    "ultra",
    "轻度",
    "中",
    "高",
    "极高",
    "最大",
    "最高",
    "超高",
  ];
  const menuSelector = [
    '[role="menu"][data-state="open"]',
    '[role="listbox"]',
    '[data-radix-menu-content][data-state="open"]',
  ].join(",");

  function textOf(element) {
    return String(
      element.getAttribute("aria-label") ||
        element.getAttribute("title") ||
        element.textContent ||
        "",
    )
      .replace(/\s+/g, " ")
      .trim();
  }

  function visible(element) {
    if (!(element instanceof HTMLElement)) return false;
    const style = getComputedStyle(element);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      style.opacity === "0"
    ) {
      return false;
    }
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function ownsCodexppAttribute(element) {
    return [element, ...element.querySelectorAll("*")].some((node) =>
      [...node.attributes].some((attribute) =>
        attribute.name.startsWith("data-codexpp-qmp-"),
      ),
    );
  }

  function triggerCandidates() {
    const containers = [
      ...document.querySelectorAll(
        "[data-codex-composer-root], [data-codex-composer], footer, form",
      ),
    ].filter(visible);
    const nodes = new Set();
    for (const container of containers) {
      if (container.matches("button,[role=button]")) nodes.add(container);
      for (const node of container.querySelectorAll("button,[role=button]")) {
        nodes.add(node);
      }
    }

    return [...nodes].filter(visible).map((element, index) => {
      const accessibleText = textOf(element);
      const excluded =
        /\b(?:microphone|send|stop|attachment|attach|voice)\b/i.test(
          accessibleText,
        ) ||
        /(?:麦克风|发送|停止|附件|语音|添加文件)/u.test(accessibleText) ||
        ownsCodexppAttribute(element);
      const candidate = {
        index,
        element,
        tag: element.tagName.toLocaleLowerCase(),
        role: element.getAttribute("role") || "",
        ariaHasPopup: element.getAttribute("aria-haspopup") || "",
        accessibleText,
        insideComposer: true,
        hasChevron: Boolean(element.querySelector("svg")),
        excluded,
      };
      return {
        ...candidate,
        score: scoreCandidate(candidate, { modelLabels: [], reasoningLabels }),
      };
    });
  }

  function findTrigger() {
    const candidates = triggerCandidates();
    const eligible = candidates.filter((candidate) => candidate.score >= 100);
    const topScore = Math.max(...eligible.map((candidate) => candidate.score), -Infinity);
    const winners = eligible.filter((candidate) => candidate.score === topScore);
    return { candidates, winners, trigger: winners.length === 1 ? winners[0].element : null };
  }

  function menuRoots() {
    return [...document.querySelectorAll(menuSelector)].filter(
      (root) =>
        visible(root) &&
        !root.closest("[data-codexpp-qmp-root]") &&
        !ownsCodexppAttribute(root),
    );
  }

  function factsFor(root) {
    return [...root.querySelectorAll("button,[role],input")]
      .filter(
        (element) => visible(element) && element.closest(menuSelector) === root,
      )
      .map((element) => ({
        tag: element.tagName.toLocaleLowerCase(),
        role: element.getAttribute("role") || "",
        text: textOf(element),
        ariaLabel: element.getAttribute("aria-label"),
        ariaChecked: element.getAttribute("aria-checked"),
        ariaSelected: element.getAttribute("aria-selected"),
        ariaHasPopup: element.getAttribute("aria-haspopup"),
        ariaExpanded: element.getAttribute("aria-expanded"),
        ariaDisabled: element.getAttribute("aria-disabled"),
        dataState: element.getAttribute("data-state"),
        dataModel: element.getAttribute("data-model"),
        dataValue: element.getAttribute("data-value"),
        dataKey: element.getAttribute("data-key"),
        dataReasoningSlider: element.getAttribute("data-reasoning-slider"),
        disabled: element.matches(":disabled"),
      }));
  }

  function navigationCandidates(root) {
    return [...root.querySelectorAll("button,[role=button],[role=menuitem]")]
      .filter(
        (element) => visible(element) && element.closest(menuSelector) === root,
      )
      .map((element) => ({
        element,
        role: element.getAttribute("role") ||
          (element.tagName.toLocaleLowerCase() === "button" ? "button" : ""),
        ariaLabel: element.getAttribute("aria-label"),
        ariaHasPopup: element.getAttribute("aria-haspopup"),
        ariaExpanded: element.getAttribute("aria-expanded"),
      }));
  }

  function scopedFacts() {
    return menuRoots().flatMap((root) => {
      const facts = factsFor(root);
      const menuScope = navigationCandidates(root).some(
        (candidate) =>
          ["button", "menuitem"].includes(candidate.role) &&
          candidate.ariaHasPopup === "menu" &&
          candidate.ariaExpanded !== null &&
          candidate.ariaExpanded !== undefined,
      )
        ? "main"
        : "submenu";
      return facts.map((fact) => ({ ...fact, menuScope }));
    });
  }

  if (action === "inspect-trigger") {
    const { candidates, winners } = findTrigger();
    return {
      status: winners.length === 1 ? "ready" : "unavailable",
      code:
        winners.length === 0
          ? "trigger-not-found"
          : winners.length > 1
            ? "trigger-ambiguous"
            : null,
      candidateCount: winners.length,
      selectedText: winners.length === 1 ? winners[0].accessibleText : null,
      candidates: (winners.length > 0 ? winners : candidates)
        .filter((candidate) => candidate.score >= 100)
        .map(({ tag, role, ariaHasPopup, accessibleText, score }) => ({
          tag,
          role,
          ariaHasPopup,
          accessibleText,
          score,
        })),
    };
  }

  if (action === "trigger-html") {
    const { trigger } = findTrigger();
    return trigger ? trigger.outerHTML : null;
  }

  if (action === "menu-count") return menuRoots().length;
  if (action === "menu-html") return menuRoots().map((root) => root.outerHTML);
  if (action === "menu-facts") return scopedFacts();

  if (action === "selection-state") {
    const selections = menuRoots()
      .map((root) => extractSelection(factsFor(root)))
      .filter((selection) => selection.status === "ready");
    return selections.length === 1
      ? selections[0]
      : { status: "unavailable", value: null, missing: ["main-menu"] };
  }

  if (action === "open-menu") {
    if (menuRoots().length > 0) return { opened: true, alreadyOpen: true };
    const { trigger } = findTrigger();
    if (!trigger) return { opened: false, reason: "trigger-unavailable" };
    activatePointer(trigger, window);
    return { opened: true, alreadyOpen: false };
  }

  if (action === "toggle-trigger") {
    const { trigger } = findTrigger();
    if (!trigger) return { clicked: false };
    activatePointer(trigger, window);
    return { clicked: true };
  }

  if (action === "close-menu") {
    if (menuRoots().length === 0) return { closed: true, alreadyClosed: true };
    const target = document.activeElement instanceof HTMLElement ? document.activeElement : document.body;
    target.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        code: "Escape",
        bubbles: true,
        cancelable: true,
      }),
    );
    return { closed: true, alreadyClosed: false };
  }

  if (action === "navigate-section") {
    const roots = menuRoots();
    const candidates = roots.flatMap(navigationCandidates);
    const sectionNames = {
      model: ["Model", "模型"],
      reasoning: ["Reasoning", "Reasoning effort", "Reasoning level", "推理强度"],
      speed: ["Speed", "速度"],
    };
    const section = activateParentNavigation(
      candidates,
      sectionNames[payload.section] || [],
      matchesSectionLabel,
    );
    if (section.clicked) {
      return { clicked: true, stage: "section" };
    }
    const advanced = activateAdvanced(candidates);
    if (advanced.clicked) {
      return { clicked: true, stage: "advanced" };
    }
    return { clicked: false, stage: "unavailable" };
  }

  throw new Error(`Unknown page action: ${action}`);
}

export function buildRuntimeExpression(action, payload = {}) {
  return `(${pageAction.toString()})(${JSON.stringify(action)},${JSON.stringify(payload)},${dispatchPointerActivation.toString()},${matchesNavigationLabel.toString()},${scoreTriggerCandidate.toString()},${activateParentNavigationCandidate.toString()},${activateExplicitAdvancedCandidate.toString()},${extractOfficialSelection.toString()})`;
}

class RuntimeClient {
  constructor(webSocketUrl) {
    this.webSocketUrl = webSocketUrl;
    this.nextId = 1;
    this.pending = new Map();
    this.socket = null;
  }

  async connect() {
    this.socket = new WebSocket(this.webSocketUrl);
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("CDP WebSocket open timed out")), 3000);
      this.socket.addEventListener("open", () => {
        clearTimeout(timeout);
        resolve();
      });
      this.socket.addEventListener("error", () => {
        clearTimeout(timeout);
        reject(new Error("CDP WebSocket failed to open"));
      });
    });
    this.socket.addEventListener("message", (event) => this.onMessage(event));
    this.socket.addEventListener("close", () => this.rejectPending("CDP WebSocket closed"));
  }

  onMessage(event) {
    let message;
    try {
      message = JSON.parse(String(event.data));
    } catch {
      return;
    }
    if (!message.id || !this.pending.has(message.id)) return;
    const { resolve, reject, timeout } = this.pending.get(message.id);
    clearTimeout(timeout);
    this.pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  }

  rejectPending(reason) {
    for (const { reject, timeout } of this.pending.values()) {
      clearTimeout(timeout);
      reject(new Error(reason));
    }
    this.pending.clear();
  }

  async evaluate(action, payload = {}) {
    const expression = buildRuntimeExpression(action, payload);
    const response = await this.send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true,
    });
    if (response.exceptionDetails) {
      const detail = response.exceptionDetails.exception?.description || response.exceptionDetails.text;
      throw new Error(`Runtime.evaluate failed: ${detail}`);
    }
    return response.result?.value;
  }

  send(method, params) {
    if (method !== "Runtime.evaluate") {
      throw new Error(`Protocol method is not allowed: ${method}`);
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} timed out`));
      }, 5000);
      this.pending.set(id, { resolve, reject, timeout });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    this.socket?.close();
  }
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function waitFor(predicate, { timeout = 1500, interval = 50 } = {}) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await predicate();
    if (value) return value;
    await delay(interval);
  }
  throw new Error("Timed out waiting for official menu state");
}

async function ensureMenuOpen(client) {
  const result = await client.evaluate("open-menu");
  if (!result?.opened) throw new Error(`Could not open official menu: ${result?.reason}`);
  await waitFor(async () => (await client.evaluate("menu-count")) > 0);
}

async function ensureMenuClosed(client) {
  await client.evaluate("close-menu");
  try {
    await waitFor(async () => (await client.evaluate("menu-count")) === 0, {
      timeout: 500,
    });
    return;
  } catch {
    await client.evaluate("toggle-trigger");
    await waitFor(async () => (await client.evaluate("menu-count")) === 0);
  }
}

async function navigateToSection(client, section) {
  let result = await client.evaluate("navigate-section", { section });
  if (result?.stage === "advanced") {
    await delay(100);
    result = await client.evaluate("navigate-section", { section });
  }
  if (!result?.clicked || result.stage !== "section") {
    throw new Error(`Official ${section} navigation is unavailable`);
  }
  await delay(100);
}

async function captureSection(client, section) {
  await ensureMenuOpen(client);
  try {
    if (section) await navigateToSection(client, section);
    const html = (await client.evaluate("menu-html")) || [];
    const facts = (await client.evaluate("menu-facts")) || [];
    return { html: sanitizeHtmlFragment(html.join("\n")), facts: sanitizeFacts(facts) };
  } finally {
    await ensureMenuClosed(client);
  }
}

function sanitizeFacts(facts) {
  return facts.map((fact) => ({
    ...fact,
    text: sanitizeText(fact.text),
    ariaLabel: sanitizeText(fact.ariaLabel),
    dataModel: sanitizeText(fact.dataModel),
    dataValue: sanitizeText(fact.dataValue),
    dataKey: sanitizeText(fact.dataKey),
  }));
}

async function collectOfficialSelection(client) {
  await ensureMenuOpen(client);
  try {
    const selection = await client.evaluate("selection-state");
    if (selection?.status !== "ready" || !selection.value) {
      return {
        status: "unavailable",
        value: null,
        missing: selection?.missing || ["main-menu"],
      };
    }
    return {
      status: "ready",
      value: {
        model: sanitizeText(selection.value.model),
        reasoning: sanitizeText(selection.value.reasoning),
        speed: sanitizeText(selection.value.speed),
        fast: selection.value.fast,
      },
      missing: [],
    };
  } finally {
    await ensureMenuClosed(client);
  }
}

function submenuChoiceFacts(facts) {
  return facts.filter(
    (fact) =>
      fact.menuScope === "submenu" &&
      ["menuitem", "menuitemradio", "radio", "option"].includes(fact.role) &&
      fact.ariaHasPopup !== "menu",
  );
}

function choiceFacts(facts) {
  return submenuChoiceFacts(facts).filter(
    (fact) =>
      fact.ariaChecked == null &&
      fact.ariaSelected == null,
  );
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function normalizeModelIdentity(value) {
  return normalizeSpace(value)
    .toLocaleLowerCase()
    .replace(/^gpt[\s._-]*/u, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function modelIdentityFromFact(fact, modelLabels) {
  const labels = modelLabels.map((label) => ({
    label,
    identity: normalizeModelIdentity(label),
  }));
  const explicit = normalizeModelIdentity(fact.dataModel);
  if (explicit) {
    return labels.find(({ identity }) => identity === explicit)?.identity || null;
  }

  const text = normalizeModelIdentity(fact.text);
  const matches = labels
    .filter(({ identity }) => text === identity || text.startsWith(`${identity} `))
    .sort((left, right) => right.identity.length - left.identity.length);
  return matches[0]?.identity || null;
}

function reasoningIdentityFromFact(fact) {
  const explicitIdentities = unique(
    [fact.dataValue, fact.dataKey].map((value) =>
      normalizeSpace(value).toLocaleLowerCase(),
    ),
  );
  if (explicitIdentities.length > 1) return null;

  const [explicit = ""] = explicitIdentities;
  if (["default", "fast", "priority", "standard"].includes(explicit)) {
    return null;
  }
  return explicit || normalizeSpace(fact.text).toLocaleLowerCase() || null;
}

export function analyzeCapabilityEvidence(captures) {
  const modelChoices = choiceFacts(captures.model.facts);
  const modelLabels = unique(modelChoices.map((fact) => fact.text));
  const combinedPairs = captures.power.facts.flatMap((fact) => {
    if (!fact.dataModel) return [];
    const model = modelIdentityFromFact(fact, modelLabels);
    const reasoning = reasoningIdentityFromFact(fact);
    return model && reasoning ? [{ model, reasoning }] : [];
  });
  const uniquePairs = unique(combinedPairs.map(({ model, reasoning }) => `${model}\u0000${reasoning}`));
  const modelCoverage = unique(combinedPairs.map(({ model }) => model)).length;
  const reasoningChoices = submenuChoiceFacts(captures.reasoning.facts);
  const reasoningIdentities = reasoningChoices.map(reasoningIdentityFromFact);
  const reasoningVocabulary = unique(reasoningIdentities);
  const powerReasoningVocabulary = new Set(combinedPairs.map(({ reasoning }) => reasoning));
  const reasoningMenuIsComplete =
    reasoningChoices.length > 0 &&
    reasoningIdentities.every(Boolean) &&
    reasoningVocabulary.length === reasoningIdentities.length &&
    reasoningVocabulary.every((reasoning) => powerReasoningVocabulary.has(reasoning));
  const sliderExposed = captures.power.facts.some((fact) => fact.dataReasoningSlider != null);
  const reasoningGraphReadWithoutMutation =
    sliderExposed &&
    reasoningMenuIsComplete &&
    modelLabels.length > 0 &&
    uniquePairs.length >= modelLabels.length &&
    modelCoverage >= modelLabels.length;

  const catalogSource = reasoningGraphReadWithoutMutation ? "power-slider" : "unknown";

  const perModelFast = unique(
    [...captures.power.facts, ...captures.model.facts, ...captures.speed.facts].flatMap(
      (fact) => {
        if (!fact.dataModel) return [];
        const model = modelIdentityFromFact(fact, modelLabels);
        const semantics = `${fact.text} ${fact.dataValue || ""} ${fact.dataKey || ""}`;
        return model && (/\bfast\b/i.test(semantics) || /\bpriority\b/i.test(semantics))
          ? [model]
          : [];
      },
    ),
  );
  const globalFastContract = [...captures.power.facts, ...captures.speed.facts].some((fact) =>
    /fast (?:is )?(?:available|supported) (?:for|on) all models/i.test(fact.text),
  );
  const fastGraphReadWithoutMutation =
    (modelLabels.length > 0 && perModelFast.length === modelLabels.length) || globalFastContract;
  const fastCapabilitySource = globalFastContract
    ? "global-contract"
    : perModelFast.length === modelLabels.length && modelLabels.length > 0
      ? "per-model-control"
      : "unknown";

  return {
    catalogSource,
    reasoningGraphReadWithoutMutation,
    fastCapabilitySource,
    fastGraphReadWithoutMutation,
    diagnostics: {
      modelChoiceCount: modelChoices.length,
      modelLabelCount: modelLabels.length,
      combinedPairCount: uniquePairs.length,
      combinedModelCoverage: modelCoverage,
      perModelFastEvidenceCount: perModelFast.length,
      sliderExposed,
      globalFastContract,
    },
  };
}

async function fetchTarget(port) {
  const response = await fetch(`http://127.0.0.1:${port}/json/list`, {
    signal: AbortSignal.timeout(3000),
  });
  if (!response.ok) throw new Error(`CDP target list returned HTTP ${response.status}`);
  const targets = await response.json();
  const exact = targets.filter(
    (target) => target.type === "page" && target.url === "app://-/index.html",
  );
  if (exact.length !== 1 || !exact[0].webSocketDebuggerUrl) {
    throw new Error(`Expected one exact app://-/index.html page target, found ${exact.length}`);
  }
  return exact[0];
}

function parseArguments(argv) {
  const options = { port: 9229, out: FIXTURE_ROOT };
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--port") options.port = Number(argv[++index]);
    else if (argv[index] === "--out") options.out = path.resolve(process.cwd(), argv[++index]);
    else throw new Error(`Unknown argument: ${argv[index]}`);
  }
  if (!Number.isInteger(options.port) || options.port < 1 || options.port > 65535) {
    throw new Error("--port must be an integer between 1 and 65535");
  }
  if (path.resolve(options.out) !== FIXTURE_ROOT) {
    throw new Error(`--out must resolve to ${FIXTURE_ROOT}`);
  }
  return options;
}

async function writeFixture(out, name, html, unavailableReason) {
  const content = html || `<!-- unavailable: ${sanitizeText(unavailableReason)} -->`;
  await writeFile(path.join(out, name), `${content}\n`, "utf8");
}

export async function captureLiveFixtures({ port = 9229, out = FIXTURE_ROOT } = {}) {
  if (path.resolve(out) !== FIXTURE_ROOT) throw new Error(`Fixture output must be ${FIXTURE_ROOT}`);
  const target = await fetchTarget(port);
  const client = new RuntimeClient(target.webSocketDebuggerUrl);
  await client.connect();

  const captureFailures = [];
  try {
    await ensureMenuClosed(client).catch(() => {});
    const trigger = await client.evaluate("inspect-trigger");
    const triggerHtml = sanitizeHtmlFragment((await client.evaluate("trigger-html")) || "");
    const before = await collectOfficialSelection(client);

    const captures = {};
    for (const [key, section] of [
      ["power", null],
      ["model", "model"],
      ["reasoning", "reasoning"],
      ["speed", "speed"],
    ]) {
      try {
        captures[key] = await captureSection(client, section);
      } catch (error) {
        captureFailures.push(`${key}: ${sanitizeText(error.message)}`);
        captures[key] = { html: "", facts: [] };
        await ensureMenuClosed(client).catch(() => {});
      }
    }

    const after = await collectOfficialSelection(client);
    const selectionProofAvailable = before.status === "ready" && after.status === "ready";
    const beforeHash = before.value ? hashOfficialSelection(before.value) : null;
    const afterHash = after.value ? hashOfficialSelection(after.value) : null;
    const capability = analyzeCapabilityEvidence(captures);
    const evidence = buildEvidence({
      appVersion: APP_VERSION,
      url: target.url,
      triggerCandidateCount: trigger?.candidateCount ?? 0,
      catalogSource: capability.catalogSource,
      reasoningGraphReadWithoutMutation: capability.reasoningGraphReadWithoutMutation,
      fastCapabilitySource: capability.fastCapabilitySource,
      fastGraphReadWithoutMutation: capability.fastGraphReadWithoutMutation,
      selectionProofAvailable,
      selectionMutated: selectionProofAvailable ? beforeHash !== afterHash : null,
      selectionSummary: {
        algorithm: "sha256",
        before: before.value,
        after: after.value,
        beforeHash,
        afterHash,
        beforeMissing: before.missing,
        afterMissing: after.missing,
      },
      capturedAt: new Date().toISOString(),
      diagnostics: capability.diagnostics,
      captureFailures,
    });

    await mkdir(out, { recursive: true });
    await writeFixture(out, "trigger-closed.html", triggerHtml, trigger?.code || "trigger unavailable");
    await writeFixture(out, "menu-root.html", captures.power.html, "official menu root unavailable");
    await writeFixture(out, "power-view.html", captures.power.html, "Power view unavailable");
    await writeFixture(out, "model-menu.html", captures.model.html, "Model menu unavailable");
    await writeFixture(out, "reasoning-menu.html", captures.reasoning.html, "Reasoning menu unavailable");
    await writeFixture(out, "speed-menu.html", captures.speed.html, "Speed menu unavailable");
    await writeFile(path.join(out, "evidence.json"), `${JSON.stringify(evidence, null, 2)}\n`, "utf8");
    return evidence;
  } finally {
    await ensureMenuClosed(client).catch(() => {});
    client.close();
  }
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  const evidence = await captureLiveFixtures(options);
  process.stdout.write(
    `${JSON.stringify({ status: evidence.status, blockedReasons: evidence.blockedReasons }, null, 2)}\n`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === SCRIPT_PATH) {
  main().catch((error) => {
    process.stderr.write(`${error.stack || error.message}\n`);
    process.exitCode = 1;
  });
}
