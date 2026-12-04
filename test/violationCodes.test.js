"use strict";

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const {
  CODE,
  codeForThreat,
  codeForProcessCategory,
  isKnownCode,
} = require("../src/shared/violationCodes");
const { CATEGORIES } = require("../src/shared/blocklist");

const ALL = Object.values(CODE);

test("codes are unique, frozen snake_case strings", () => {
  assert.ok(Object.isFrozen(CODE));
  assert.strictEqual(new Set(ALL).size, ALL.length);
  for (const code of ALL) {
    assert.match(code, /^[a-z]+(_[a-z]+)*$/);
  }
});

test("isKnownCode accepts exactly the codes", () => {
  for (const code of ALL) {
    assert.strictEqual(isKnownCode(code), true);
  }
  for (const other of ["", "BLOCKED_APP", "unknown", null, undefined, 1, {}]) {
    assert.strictEqual(isKnownCode(other), false);
  }
});

test("agent threat types map to their codes, anything else to suspicious_activity", () => {
  const expected = {
    ai_cheating_tool: CODE.AI_TOOL,
    transparent_overlay: CODE.OVERLAY,
    renamed_blocked_app: CODE.RENAMED_APP,
    suspicious_network: CODE.AI_SIGNAL,
    suspicious_window_title: CODE.AI_SIGNAL,
    remote_session: CODE.REMOTE_SESSION,
    virtual_machine: CODE.VIRTUAL_MACHINE,
    virtual_camera: CODE.VIRTUAL_CAMERA,
    suspicious_dll: CODE.SUSPICIOUS_ACTIVITY,
    browser_automation: CODE.SUSPICIOUS_ACTIVITY,
    made_up: CODE.SUSPICIOUS_ACTIVITY,
  };
  for (const [type, code] of Object.entries(expected)) {
    assert.strictEqual(codeForThreat({ type }), code, type);
  }
  assert.strictEqual(codeForThreat(null), CODE.SUSPICIOUS_ACTIVITY);
  assert.strictEqual(codeForThreat({}), CODE.SUSPICIOUS_ACTIVITY);
});

test("every threat type given its own code is one the agent actually reports", () => {
  const agent = fs.readFileSync(path.join(__dirname, "../agent.py"), "utf8");
  const reported = new Set([...agent.matchAll(/"type":\s*"([a-z_]+)"/g)].map((m) => m[1]));
  for (const type of [
    "ai_cheating_tool",
    "transparent_overlay",
    "renamed_blocked_app",
    "remote_session",
    "virtual_machine",
    "virtual_camera",
  ]) {
    assert.ok(reported.has(type), `agent.py no longer reports "${type}"`);
  }
});

test("only the ai blocklist category is ai_tool; the rest are blocked_app", () => {
  for (const category of CATEGORIES) {
    assert.strictEqual(
      codeForProcessCategory(category),
      category === "ai" ? CODE.AI_TOOL : CODE.BLOCKED_APP,
      category
    );
  }
});

test("docs/web-contract.md documents every code for the interview site", () => {
  const doc = fs.readFileSync(path.join(__dirname, "../docs/web-contract.md"), "utf8");
  const section = doc.match(/## Codes[\s\S]*?(?=\n## )/);
  assert.ok(section, "could not locate the Codes section");
  for (const code of ALL) {
    assert.match(section[0], new RegExp(`\\|\\s*\`${code}\`\\s*\\|`), `${code} is undocumented`);
  }
});

test("displays, blocked apps, app threats and leaving the window are left to the site", () => {
  const { isStrikeCode } = require("../src/shared/violationCodes");
  const siteDecides = [
    CODE.BLOCKED_APP,
    CODE.AI_TOOL,
    CODE.RENAMED_APP,
    CODE.REMOTE_SESSION,
    CODE.VIRTUAL_MACHINE,
    CODE.EXTERNAL_DISPLAY,
    CODE.MIRRORED_DISPLAY,
    CODE.FOCUS_LOST,
    CODE.VIRTUAL_DESKTOP,
    CODE.AGENT_UNREACHABLE,
    CODE.AI_SIGNAL,
    CODE.CHECK_UNVERIFIED,
    CODE.WINDOW_MINIMIZE,
    CODE.FULLSCREEN_EXIT,
    CODE.LAUNCH_LINK,
  ];
  for (const code of Object.values(CODE)) {
    assert.strictEqual(isStrikeCode(code), siteDecides.includes(code), code);
  }
});

test("only the agent's process threats can be closed", () => {
  const { isClosableThreatCode } = require("../src/shared/violationCodes");
  for (const code of Object.values(CODE)) {
    assert.strictEqual(
      isClosableThreatCode(code),
      code === CODE.AI_TOOL || code === CODE.RENAMED_APP,
      code
    );
  }
});

test("threat events name the code and the apps, nothing else", () => {
  const { threatEvent } = require("../src/shared/violationCodes");
  assert.strictEqual(
    threatEvent(CODE.AI_TOOL, ["Cluely", "Cluely", ""]),
    "AI tool detected: Cluely"
  );
  assert.strictEqual(threatEvent(CODE.VIRTUAL_MACHINE), "Virtual machine detected");
  assert.strictEqual(threatEvent("nope", []), "Suspicious activity detected");
});
