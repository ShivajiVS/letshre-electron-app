"use strict";

/**
 * src/renderer/dashboard.js hand-mirrors isProfileIncomplete from
 * src/shared/candidateProfile.js (the renderer is sandboxed and can't
 * require() it). Read as source text, like test/loginValidators.test.js:
 * dashboard.js touches `document` at load, so it can't be required here.
 */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const { isProfileIncomplete } = require("../src/shared/candidateProfile");

const dashboardSrc = fs.readFileSync(path.join(__dirname, "../src/renderer/dashboard.js"), "utf8");
const sharedSrc = fs.readFileSync(
  path.join(__dirname, "../src/shared/candidateProfile.js"),
  "utf8"
);

const bodyOf = (src) => {
  const match = src.match(/function isProfileIncomplete\(data\) \{\s*([^}]*?)\s*\}/);
  assert.ok(match, "could not find isProfileIncomplete");
  return match[1];
};

test("only is_profile: false is an incomplete profile", () => {
  assert.strictEqual(isProfileIncomplete({ is_profile: false }), true);
  assert.strictEqual(isProfileIncomplete({ is_profile: true }), false);
  // A response without the field must not lock every candidate out.
  assert.strictEqual(isProfileIncomplete({}), false);
  assert.strictEqual(isProfileIncomplete(null), false);
  assert.strictEqual(isProfileIncomplete(undefined), false);
});

test("dashboard.js applies the same rule as main", () => {
  assert.strictEqual(bodyOf(dashboardSrc), bodyOf(sharedSrc));
});

test("the dashboard has a message for an incomplete profile in every locale", () => {
  const dir = path.join(__dirname, "../assets/locales");
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".json"))) {
    const text = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")).dashboard
      ?.profileIncomplete;
    assert.ok(
      typeof text === "string" && text.trim(),
      `${file} is missing dashboard.profileIncomplete`
    );
  }
});
