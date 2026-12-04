"use strict";

// Whether a running browser shows a window: one started by Windows with none
// is logged, not struck.

const { test, beforeEach } = require("node:test");
const assert = require("node:assert");

const { hasVisibleWindow, invalidateWindowProbe } = require("../src/detector/windowProbe");

beforeEach(() => invalidateWindowProbe());

test("asks about the image without its .exe", async () => {
  const asked = [];
  const probe = async (name) => {
    asked.push(name);
    return false;
  };
  assert.strictEqual(await hasVisibleWindow("MSEdge.exe", { platform: "win32", probe }), false);
  assert.deepStrictEqual(asked, ["msedge"]);
});

test("an answer is reused for a while, then asked again", async () => {
  let clock = 0;
  let calls = 0;
  const deps = { platform: "win32", now: () => clock, probe: async () => (++calls, true) };
  await hasVisibleWindow("chrome.exe", deps);
  clock += 5000;
  await hasVisibleWindow("chrome.exe", deps);
  assert.strictEqual(calls, 1);
  clock += 10000;
  await hasVisibleWindow("chrome.exe", deps);
  assert.strictEqual(calls, 2);
});

test("a failed probe is not remembered, so the next one asks again", async () => {
  let calls = 0;
  const deps = { platform: "win32", probe: async () => (++calls, null) };
  assert.strictEqual(await hasVisibleWindow("chrome.exe", deps), null);
  assert.strictEqual(await hasVisibleWindow("chrome.exe", deps), null);
  assert.strictEqual(calls, 2);
});

test("can't tell off Windows, or for a name that isn't plainly a file name", async () => {
  const probe = async () => {
    throw new Error("must not run");
  };
  assert.strictEqual(
    await hasVisibleWindow("Google Chrome.app", { platform: "darwin", probe }),
    null
  );
  assert.strictEqual(
    await hasVisibleWindow("x'; Stop-Computer; '", { platform: "win32", probe }),
    null
  );
});
