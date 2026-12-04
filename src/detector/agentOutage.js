// Keeps count of the security agent's outages during one interview. The agent
// is ours, so an outage never costs the candidate a strike: the app restarts it
// silently and each outage is only logged. A long or repeated outage flags the
// interview for a reviewer, who has the recording, instead.

"use strict";

const { AGENT_OUTAGE_REVIEW_MS, AGENT_OUTAGE_REVIEW_COUNT } = require("../shared/constants");

/**
 * @typedef {object} OutageReport
 * @property {"down"|"up"|"review"} phase - it stopped answering, it is back, or the interview needs review
 * @property {number} number - which outage this is, from 1
 * @property {number} startedAt - epoch ms
 * @property {number} [endedAt] - "up" only
 * @property {number} [durationMs] - "up" only
 * @property {number} outages - outages so far this interview
 * @property {number} totalDownMs - time the agent has been down this interview, this outage included
 * @property {boolean} review - the interview needs a reviewer's look
 */

/**
 * @param {{now?: () => number, reviewAfterMs?: number, reviewAfterOutages?: number}} [opts]
 */
function createAgentOutageTracker({
  now = Date.now,
  reviewAfterMs = AGENT_OUTAGE_REVIEW_MS,
  reviewAfterOutages = AGENT_OUTAGE_REVIEW_COUNT,
} = {}) {
  let current = null; // { number, startedAt }
  let outages = 0;
  let closedDownMs = 0;
  let review = false;

  const downMs = (t) => closedDownMs + (current ? t - current.startedAt : 0);

  /** Flags the interview once; true only the time it flips. */
  function flag(t) {
    if (review || (downMs(t) < reviewAfterMs && outages <= reviewAfterOutages)) {
      return false;
    }
    review = true;
    return true;
  }

  const base = (t) => ({
    number: current.number,
    startedAt: current.startedAt,
    outages,
    totalDownMs: downMs(t),
  });

  return {
    /**
     * The agent stopped answering. Null while an outage is already open.
     * @param {number} [startedAt] - when it first missed, if earlier than now
     * @returns {OutageReport|null}
     */
    down(startedAt = now()) {
      if (current) {
        return null;
      }
      outages += 1;
      current = { number: outages, startedAt };
      const t = now();
      flag(t);
      return { phase: "down", ...base(t), review };
    },

    /**
     * Still down: reports once, when this outage pushes the interview over
     * the review threshold.
     * @returns {OutageReport|null}
     */
    stillDown() {
      const t = now();
      if (!current || !flag(t)) {
        return null;
      }
      return { phase: "review", ...base(t), review };
    },

    /**
     * The agent answers again. Null when no outage was open.
     * @returns {OutageReport|null}
     */
    up() {
      if (!current) {
        return null;
      }
      const t = now();
      const report = {
        phase: "up",
        ...base(t),
        endedAt: t,
        durationMs: t - current.startedAt,
        review,
      };
      closedDownMs += report.durationMs;
      current = null;
      return report;
    },

    isDown: () => current !== null,

    reset() {
      current = null;
      outages = 0;
      closedDownMs = 0;
      review = false;
    },
  };
}

module.exports = { createAgentOutageTracker };
