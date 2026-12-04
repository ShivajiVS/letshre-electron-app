"use strict";

// Closing blocked apps during the interview: one close at a time per app, a
// budget per incident, and nothing once the interview is over.

const { test } = require("node:test");
const assert = require("node:assert");

const { createLiveAppCloser } = require("../src/detector/liveAppCloser");

function setup(overrides = {}) {
  const calls = { apps: [], threats: [], results: [] };
  let clock = 0;
  let active = true;
  const pending = [];
  const closer = createLiveAppCloser({
    killApp: (name) =>
      new Promise((resolve) => {
        calls.apps.push(name);
        pending.push(resolve);
      }),
    killThreat: async (pid, name, allowed) => {
      calls.threats.push({ pid, name, allowed });
      return { outcome: "closed" };
    },
    isActive: () => active,
    onResult: (r) => calls.results.push(r),
    now: () => clock,
    enabled: true,
    maxAttempts: 3,
    resetMs: 20000,
    ...overrides,
  });
  return {
    closer,
    calls,
    advance: (ms) => (clock += ms),
    end: () => (active = false),
    finish: async (outcome = "closed") => {
      for (const resolve of pending.splice(0)) {
        resolve({ outcome });
      }
      await new Promise((r) => setImmediate(r));
    },
  };
}

test("a tick that finds the app while it is being closed joins that close", async () => {
  const s = setup();
  const [first] = s.closer.closeApps(["zoom.exe"]);
  const [second] = s.closer.closeApps(["zoom.exe"]);
  assert.strictEqual(first, second);
  assert.deepStrictEqual(s.calls.apps, ["zoom.exe"]);
  await s.finish();
  assert.deepStrictEqual(
    s.calls.results.map((r) => [r.target, r.attempt, r.result.outcome]),
    [["app:zoom.exe", 1, "closed"]]
  );
});

test("an app that keeps coming back is tried at most 3 times per incident", async () => {
  const s = setup();
  for (let i = 0; i < 6; i++) {
    s.closer.closeApps(["anydesk.exe"]);
    await s.finish("access-denied");
    s.advance(5000);
  }
  assert.strictEqual(s.calls.apps.length, 3);
  assert.deepStrictEqual(
    s.calls.results.map((r) => r.attempt),
    [1, 2, 3]
  );
});

test("an app gone for longer than the reset starts a new budget", async () => {
  const s = setup();
  for (let i = 0; i < 3; i++) {
    s.closer.closeApps(["chrome.exe"]);
    await s.finish("respawned");
  }
  assert.deepStrictEqual(s.closer.closeApps(["chrome.exe"]), []);
  s.advance(20001);
  assert.strictEqual(s.closer.closeApps(["chrome.exe"]).length, 1);
  assert.strictEqual(s.calls.apps.length, 4);
});

test("each app has its own close", () => {
  const s = setup();
  s.closer.closeApps(["zoom.exe", "chrome.exe", "zoom.exe"]);
  assert.deepStrictEqual(s.calls.apps, ["zoom.exe", "chrome.exe"]);
});

test("nothing is closed once the interview is over", () => {
  const s = setup();
  s.end();
  assert.deepStrictEqual(s.closer.closeApps(["zoom.exe"]), []);
  assert.deepStrictEqual(s.calls.apps, []);
});

test("nothing is closed when live close is turned off", () => {
  const s = setup({ enabled: false });
  assert.strictEqual(s.closer.enabled, false);
  assert.deepStrictEqual(s.closer.closeApps(["zoom.exe"]), []);
  assert.deepStrictEqual(s.calls.apps, []);
});

test("reset forgets every incident", async () => {
  const s = setup();
  for (let i = 0; i < 3; i++) {
    s.closer.closeApps(["zoom.exe"]);
    await s.finish("respawned");
  }
  s.closer.reset();
  assert.strictEqual(s.closer.closeApps(["zoom.exe"]).length, 1);
});

test("a kill that throws is reported as a failed attempt", async () => {
  const results = [];
  const closer = createLiveAppCloser({
    killApp: async () => {
      throw new Error("boom");
    },
    killThreat: async () => ({}),
    isActive: () => true,
    onResult: (r) => results.push(r),
    enabled: true,
  });
  await Promise.all(closer.closeApps(["zoom.exe"]));
  assert.strictEqual(results[0].result.outcome, "spawn-error");
});

test("agent threats are closed by their reported PID only", async () => {
  const s = setup();
  await Promise.all(
    s.closer.closeThreats([
      { pid: 4321, process: "Cluely.exe" },
      { pid: 0, process: "nope.exe" },
      { process: "nopid.exe" },
      { pid: 77, process: "" },
    ])
  );
  assert.strictEqual(s.calls.threats.length, 1);
  const [{ pid, name, allowed }] = s.calls.threats;
  assert.strictEqual(pid, 4321);
  assert.strictEqual(name, "cluely.exe");
  assert.deepStrictEqual([...allowed], [[4321, "cluely.exe"]]);
});
