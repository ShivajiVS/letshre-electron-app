"use strict";

// Agent outages: never the candidate's fault, so only counted, and a long or
// repeated one flags the interview for review.

const { test } = require("node:test");
const assert = require("node:assert");

const { createAgentOutageTracker } = require("../src/detector/agentOutage");

function tracker(opts = {}) {
  let clock = 1_000;
  const t = createAgentOutageTracker({
    now: () => clock,
    reviewAfterMs: 300_000,
    reviewAfterOutages: 5,
    ...opts,
  });
  return { t, advance: (ms) => (clock += ms), at: () => clock };
}

test("an outage is reported once when it starts and once when it ends", () => {
  const { t, advance } = tracker();
  const down = t.down(500);
  assert.deepStrictEqual(down, {
    phase: "down",
    number: 1,
    startedAt: 500,
    outages: 1,
    totalDownMs: 500,
    review: false,
  });
  assert.strictEqual(t.down(), null, "still the same outage");
  advance(11_500);
  const up = t.up();
  assert.strictEqual(up.phase, "up");
  assert.strictEqual(up.durationMs, 12_000);
  assert.strictEqual(up.totalDownMs, 12_000);
  assert.strictEqual(t.up(), null);
  assert.strictEqual(t.isDown(), false);
});

test("down 5 minutes in total flags the interview for review, once", () => {
  const { t, advance } = tracker();
  t.down();
  advance(200_000);
  t.up();
  t.down();
  advance(99_999);
  assert.strictEqual(t.stillDown(), null);
  advance(1);
  const review = t.stillDown();
  assert.strictEqual(review.phase, "review");
  assert.strictEqual(review.totalDownMs, 300_000);
  assert.strictEqual(review.review, true);
  advance(60_000);
  assert.strictEqual(t.stillDown(), null, "flagged only once");
  assert.strictEqual(t.up().review, true, "later reports keep the flag");
});

test("more than 5 outages flags the interview for review", () => {
  const { t, advance } = tracker();
  for (let i = 1; i <= 5; i++) {
    assert.strictEqual(t.down().review, false);
    advance(1_000);
    t.up();
  }
  const sixth = t.down();
  assert.strictEqual(sixth.number, 6);
  assert.strictEqual(sixth.review, true);
});

test("reset starts the next interview clean", () => {
  const { t } = tracker({ reviewAfterOutages: 0 });
  assert.strictEqual(t.down().review, true);
  t.reset();
  assert.strictEqual(t.isDown(), false);
  const { t: fresh } = tracker();
  assert.strictEqual(fresh.down().number, 1);
});
