"use strict";

// What the live session attaches to the violations it pushes, and display
// changes mid-interview.

const { test, mock, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert");
const { EventEmitter } = require("node:events");
const axios = require("axios");

const { loadSystemChecks } = require("./_preflightHarness");
const { IPC } = require("../src/shared/constants");
const { CODE } = require("../src/shared/violationCodes");
const logger = require("../src/main/logger");

const settle = async () => {
  for (let i = 0; i < 10; i++) {
    await new Promise((resolve) => setImmediate(resolve));
  }
};

function fakeWin() {
  const webContents = new EventEmitter();
  const sent = [];
  webContents.send = (channel, payload) => sent.push({ channel, payload });
  return { webContents, sent, isDestroyed: () => false };
}

let h;
let win;
let backendPosts;

beforeEach(() => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  backendPosts = [];
  mock.method(axios, "post", async (url) => {
    backendPosts.push(url);
    return { data: {} };
  });
  h = loadSystemChecks();
  win = fakeWin();
});

afterEach(() => {
  h.unload();
  mock.restoreAll();
  mock.timers.reset();
});

const pushed = () => win.sent.filter((m) => m.channel === IPC.PUSH_VIOLATION).map((m) => m.payload);

async function startSession() {
  h.checks.start(win);
  await settle();
}

function raise(event = "Attempt to close interview window") {
  h.checks.sendViolation(win, event, "high", { code: CODE.CLOSE_ATTEMPT });
}

// ─── Session ids, app version, recording offset ──────────────────────────────

test("a violation carries the session ids, app version and recording offset", async () => {
  await startSession();
  h.checks.setSessionContext({ sessionId: "sess-1", interviewId: "int-9" });
  h.fake.recordingOffsetMs = 61250;
  raise();
  await settle();

  const [violation] = pushed();
  assert.strictEqual(violation.sessionId, "sess-1");
  assert.strictEqual(violation.interviewId, "int-9");
  assert.strictEqual(violation.recordingOffsetMs, 61250);
  assert.ok("appVersion" in violation);
});

test("a violation raised before the site sent its ids gets them on redelivery", async () => {
  await startSession();
  raise();
  await settle();
  assert.strictEqual(pushed()[0].sessionId, null);
  assert.strictEqual(pushed()[0].recordingOffsetMs, null);

  h.checks.setSessionContext({ sessionId: "sess-1", interviewId: "int-9" });
  win.webContents.emit("did-finish-load");

  const redelivered = pushed().at(-1);
  assert.strictEqual(redelivered.redelivered, true);
  assert.strictEqual(redelivered.sessionId, "sess-1");
  assert.strictEqual(redelivered.interviewId, "int-9");
});

test("the session ids are forgotten when the session ends", async () => {
  await startSession();
  h.checks.setSessionContext({ sessionId: "sess-1", interviewId: "int-9" });
  assert.strictEqual(logger.getSessionId(), "sess-1");
  h.checks.stop();
  assert.strictEqual(logger.getSessionId(), null);

  await startSession();
  raise("Fullscreen exit attempt");
  await settle();
  assert.strictEqual(pushed().at(-1).sessionId, null);
});

test("audit events carry the run id and session id", async () => {
  await startSession();
  h.checks.setSessionContext({ sessionId: "sess-1", interviewId: "int-9" });
  raise();

  const entry = h.checks.getAuditLog().find((e) => e.type === "violation");
  assert.strictEqual(entry.runId, logger.runId);
  assert.strictEqual(entry.sessionId, "sess-1");
});

test("a session posts nothing to the backend: no heartbeat, no violation reports", async () => {
  await startSession();
  h.checks.setSessionContext({ sessionId: "sess-1", interviewId: "int-9" });
  raise();
  mock.timers.tick(60_000);
  await settle();
  h.checks.stop();
  await settle();
  assert.deepStrictEqual(backendPosts, []);
});

// ─── Display changes during the interview ───────────────────────────────────

test("a display change mid-interview runs one debounced detection tick", async () => {
  let probes = 0;
  h.fake.hdmi = async () => {
    probes += 1;
    return { detected: false, status: "clear", count: 1, monitors: [] };
  };
  await startSession();
  const before = probes;

  h.screen.emit("display-added");
  h.screen.emit("display-removed");
  h.screen.emit("display-added");
  mock.timers.tick(299);
  await settle();
  assert.strictEqual(probes, before, "still waiting out the debounce");

  mock.timers.tick(1);
  await settle();
  assert.strictEqual(probes, before + 1, "one tick for the burst");
});

test("a display plugged in mid-interview is reported within a second", async () => {
  await startSession();
  h.fake.hdmi = async () => ({
    detected: true,
    status: "violation",
    count: 2,
    reason: "External display detected (2 displays)",
  });

  h.screen.emit("display-added");
  mock.timers.tick(300);
  await settle();

  assert.ok(pushed().some((p) => p.code === CODE.EXTERNAL_DISPLAY));
});

test("stopping the session removes its display listeners", async () => {
  await startSession();
  assert.strictEqual(h.screen.listenerCount("display-added"), 1);
  h.checks.start(win);
  assert.strictEqual(h.screen.listenerCount("display-added"), 1, "never registered twice");

  h.checks.stop();
  assert.strictEqual(h.screen.listenerCount("display-added"), 0);
  assert.strictEqual(h.screen.listenerCount("display-removed"), 0);
});

// ─── Blocked apps mid-interview: a strike, and the app closes them ──────────

test("a blocked app mid-interview is a strike, not a hard block, and is closed", async () => {
  h.fake.processes = async () => ({ found: ["zoom.exe"], status: "clear" });
  await startSession();

  const [v] = pushed();
  assert.strictEqual(v.code, CODE.BLOCKED_APP);
  assert.strictEqual(v.category, "meeting");
  assert.strictEqual(v.isHardBlock, false);
  assert.strictEqual(v.autoClose, true);
  assert.strictEqual(v.background, undefined);
  assert.deepStrictEqual(h.fake.kills, ["zoom.exe"]);
  const closed = h.checks.getAuditLog().find((e) => e.type === "live_close");
  assert.deepStrictEqual(closed.data, { target: "app:zoom.exe", attempt: 1, outcome: "closed" });
});

test("an app that stays is closed at most 3 times, and stays a strike", async () => {
  h.fake.processes = async () => ({ found: ["anydesk.exe"], status: "clear" });
  h.fake.kill = async () => ({ outcome: "access-denied" });
  await startSession();
  for (let i = 0; i < 6; i++) {
    mock.timers.tick(5000);
    await settle();
  }
  assert.strictEqual(h.fake.kills.length, 3);
  assert.ok(pushed().every((v) => v.isHardBlock === false));
});

test("a browser with no window is closed and sent as background, not a strike", async () => {
  h.fake.processes = async () => ({ found: ["msedge.exe", "chrome.exe"], status: "clear" });
  h.fake.windows = { "msedge.exe": false, "chrome.exe": true };
  await startSession();

  const shown = pushed().find((v) => !v.background);
  const background = pushed().find((v) => v.background);
  assert.deepStrictEqual(shown.apps, ["Google Chrome"]);
  assert.strictEqual(shown.severity, "high");
  assert.deepStrictEqual(background.apps, ["Microsoft Edge"]);
  assert.strictEqual(background.code, CODE.BLOCKED_APP);
  assert.strictEqual(background.isHardBlock, false);
  assert.deepStrictEqual(h.fake.kills.sort(), ["chrome.exe", "msedge.exe"]);
});

test("a browser the probe can't vouch for counts as showing a window", async () => {
  h.fake.processes = async () => ({ found: ["msedge.exe"], status: "clear" });
  h.fake.windows = { "msedge.exe": null };
  await startSession();
  assert.strictEqual(pushed().filter((v) => v.background).length, 0);
  assert.strictEqual(pushed()[0].code, CODE.BLOCKED_APP);
});

test("an AI tool the agent found is a strike and is closed by its PID", async () => {
  h.fake.status = async () => ({
    safe_to_proceed: false,
    degraded: false,
    physical_monitors: 1,
    threats: [{ type: "ai_cheating_tool", severity: "HIGH", process: "Cluely.exe", pid: 4321 }],
  });
  await startSession();
  const v = pushed().find((p) => p.code === CODE.AI_TOOL);
  assert.strictEqual(v.isHardBlock, false);
  assert.strictEqual(v.autoClose, true);
  assert.deepStrictEqual(
    h.fake.threatKills.map(({ pid, name }) => [pid, name]),
    [[4321, "cluely.exe"]]
  );
});

test("a remote session or virtual machine is a strike and nothing is closed", async () => {
  h.fake.status = async () => ({
    safe_to_proceed: false,
    degraded: false,
    physical_monitors: 1,
    threats: [
      { type: "remote_session", severity: "HIGH" },
      { type: "virtual_machine", severity: "HIGH" },
    ],
  });
  await startSession();
  const codes = pushed().map((v) => [v.code, v.isHardBlock, v.autoClose]);
  assert.deepStrictEqual(codes.sort(), [
    [CODE.REMOTE_SESSION, false, undefined],
    [CODE.VIRTUAL_MACHINE, false, undefined],
  ]);
  assert.deepStrictEqual(h.fake.threatKills, []);
});

test("nothing is closed after the session ends", async () => {
  await startSession();
  h.checks.stop();
  h.fake.processes = async () => ({ found: ["zoom.exe"], status: "clear" });
  await h.checks._internal.runDetectionTick(win);
  await settle();
  assert.deepStrictEqual(h.fake.kills, []);
});

// ─── Agent outages: restarted silently, logged, never a strike ───────────────

const agentDown = async () => {
  throw new Error("agent down");
};

async function ticks(n) {
  for (let i = 0; i < n; i++) {
    mock.timers.tick(5000);
    await settle();
  }
}

test("one missed answer is ignored; two in a row restart the agent and log an outage", async () => {
  h.fake.status = agentDown;
  await startSession();
  assert.deepStrictEqual(pushed(), []);
  assert.strictEqual(h.fake.restarts, 0);

  await ticks(1);
  const [down] = pushed();
  assert.strictEqual(down.code, CODE.AGENT_UNREACHABLE);
  assert.strictEqual(down.isHardBlock, false);
  assert.strictEqual(down.severity, "medium");
  assert.strictEqual(down.agentOutage.phase, "down");
  assert.strictEqual(down.agentOutage.number, 1);
  assert.strictEqual(down.agentOutage.cause, "not_responding");
  assert.strictEqual(down.agentOutage.review, false);
  assert.strictEqual(h.fake.restarts, 1);
});

test("an agent that stays down keeps being restarted but is reported once", async () => {
  h.fake.status = agentDown;
  await startSession();
  await ticks(6);
  assert.strictEqual(pushed().length, 1);
  assert.ok(h.fake.restarts >= 2);
  assert.ok(pushed().every((v) => v.isHardBlock === false));
});

test("when the agent answers again the outage is closed with its duration", async () => {
  h.fake.status = agentDown;
  await startSession();
  await ticks(1);
  h.fake.status = async () => ({
    threats: [],
    safe_to_proceed: true,
    degraded: false,
    physical_monitors: 1,
  });
  await ticks(1);

  const up = pushed().find((v) => v.agentOutage?.phase === "up");
  assert.strictEqual(up.code, CODE.AGENT_UNREACHABLE);
  assert.strictEqual(up.agentOutage.number, 1);
  assert.ok(Number.isInteger(up.agentOutage.durationMs));
  const audited = h.checks.getAuditLog().filter((e) => e.type === "agent_outage");
  assert.deepStrictEqual(
    audited.map((e) => e.data.phase),
    ["down", "up"]
  );
});

test("an agent that exited is reported as exited, with what was open at the time", async () => {
  h.fake.status = agentDown;
  h.fake.health = { running: false, blocked: false, lastExit: { code: 1, at: Date.now() } };
  h.fake.runningTools = ["taskmgr.exe"];
  await startSession();
  h.checks.sendViolation(win, "Left the interview window: Task Manager", "high", {
    code: CODE.FOCUS_LOST,
  });
  await ticks(1);

  const down = pushed().find((v) => v.code === CODE.AGENT_UNREACHABLE);
  assert.strictEqual(down.agentOutage.cause, "exited");
  assert.strictEqual(down.agentOutage.exitCode, 1);
  assert.deepStrictEqual(down.agentOutage.evidence, ["focus_lost", "running:taskmgr.exe"]);
});

test("an agent the OS won't run is reported as blocked", async () => {
  h.fake.status = agentDown;
  h.fake.health = { running: false, blocked: true, lastExit: null };
  await startSession();
  await ticks(1);
  assert.strictEqual(pushed()[0].agentOutage.cause, "blocked");
});

test("the outage count starts again in the next interview", async () => {
  h.fake.status = agentDown;
  await startSession();
  await ticks(1);
  h.checks.stop();
  await startSession();
  await ticks(1);
  // The second push is held back by the 15s repeat cooldown; the audit log has both.
  const numbers = h.checks
    .getAuditLog()
    .filter((e) => e.type === "agent_outage")
    .map((e) => e.data.number);
  assert.deepStrictEqual(numbers, [1, 1]);
});
