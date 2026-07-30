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

function sendModelList(window, id) {
  window.dispatchEvent(
    new window.CustomEvent("codex-message-from-view", {
      detail: {
        type: "mcp-request",
        request: { id, method: "model/list", params: {} },
      },
    }),
  );
  window.dispatchEvent(
    new window.MessageEvent("message", {
      data: {
        type: "mcp-response",
        message: {
          id,
          result: {
            data: [
              {
                model: "gpt-5.6-sol",
                displayName: "5.6 Sol",
                supportedReasoningEfforts: [
                  { reasoningEffort: "high", description: "High" },
                ],
              },
            ],
          },
        },
      },
    }),
  );
}

async function executeEntry() {
  const url = new URL(ENTRY_URL);
  url.searchParams.set("execution", String(execution++));
  await import(url.href);
}

afterEach(() => {
  dom?.window.close();
  dom = undefined;
  delete globalThis.window;
  delete globalThis.document;
});

test("first execution exposes the versioned lifecycle API", async () => {
  const window = installDom();

  await executeEntry();

  assert.equal(window[API_KEY]?.version, "0.3.10");
  assert.equal(typeof window[API_KEY]?.destroy, "function");
});


test("execution observes bridge requests without replacing window.dispatchEvent", async () => {
  const window = installDom();
  const originalDispatch = window.dispatchEvent;

  await executeEntry();
  sendModelList(window, "models-1");

  assert.equal(window[API_KEY].getState().capability.status, "ready");
  assert.equal(window[API_KEY].getState().modelCount, 1);
  assert.equal(window.dispatchEvent, originalDispatch);
});

test("destroy aborts bridge request observation before reinjection", async () => {
  const window = installDom();
  const originalDispatch = window.dispatchEvent;
  await executeEntry();
  const previousApi = window[API_KEY];

  previousApi.destroy();
  await executeEntry();
  const currentApi = window[API_KEY];
  sendModelList(window, "models-2");

  assert.equal(previousApi.getState().capability.status, "loading");
  assert.equal(currentApi.getState().capability.status, "ready");
  assert.equal(currentApi.getState().capability.generation, 1);
  assert.equal(window.dispatchEvent, originalDispatch);
});

test("reinjection destroys the previous instance and leaves one API", async () => {
  const window = installDom();
  await executeEntry();
  const previousApi = window[API_KEY];
  assert.ok(previousApi, "expected the entry to expose its lifecycle API");
  const previousDestroy = previousApi.destroy;
  let destroyCalls = 0;
  previousApi.destroy = () => {
    destroyCalls += 1;
    previousDestroy();
  };

  await executeEntry();

  const currentApi = window[API_KEY];
  assert.equal(destroyCalls, 1);
  assert.notEqual(currentApi, previousApi);
  assert.deepEqual(
    Object.keys(window).filter((key) => key === API_KEY),
    [API_KEY],
  );

  previousDestroy();
  assert.equal(window[API_KEY], currentApi);
});

test("destroy is idempotent and removes owned DOM", async () => {
  const window = installDom();
  const root = window.document.createElement("div");
  root.setAttribute("data-codexpp-qmp-root", "");
  const style = window.document.createElement("style");
  style.id = "codexpp-qmp-style";
  window.document.body.append(root, style);
  await executeEntry();
  const api = window[API_KEY];
  assert.ok(api, "expected the entry to expose its lifecycle API");

  api.destroy();
  api.destroy();

  assert.equal(window.document.querySelector("[data-codexpp-qmp-root]"), null);
  assert.equal(window.document.querySelector("#codexpp-qmp-style"), null);
  assert.equal(Object.hasOwn(window, API_KEY), false);
});

test("destroy removes its owned API after version is overwritten", async () => {
  const window = installDom();
  await executeEntry();
  const api = window[API_KEY];
  assert.ok(api, "expected the entry to expose its lifecycle API");
  api.version = "overwritten";

  api.destroy();

  assert.equal(Object.hasOwn(window, API_KEY), false);
});
