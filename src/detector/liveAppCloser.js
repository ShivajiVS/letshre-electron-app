// Closes blocked apps found during the interview. The candidate can't close
// them: the window is locked down and the taskbars are hidden. Each finding is
// already a strike on the site; closing it keeps one finding from turning into
// a strike every few minutes until the limit ends the interview.
//
// - Never elevated: a UAC prompt would cover the interview.
// - One close at a time per app: a tick that finds it again while it is being
//   closed joins that close.
// - At most LIVE_CLOSE_MAX_ATTEMPTS per incident, so an app a service keeps
//   restarting can't make us kill it every 5s. An app not seen for
//   LIVE_CLOSE_RESET_MS is gone, and its next appearance starts a new budget.

"use strict";

const {
  LIVE_AUTO_CLOSE,
  LIVE_CLOSE_MAX_ATTEMPTS,
  LIVE_CLOSE_RESET_MS,
} = require("../shared/constants");

/**
 * @typedef {object} CloseAttempt
 * @property {string} target - "app:<image>" or "pid:<pid>:<image>"
 * @property {number} attempt - 1-based, within the incident
 * @property {{outcome: string, error?: string}} result - processKiller's KillResult
 */

/**
 * @param {object} deps
 * @param {(name: string) => Promise<object>} deps.killApp - a blocklisted image name
 * @param {(pid: number, name: string, allowed: Map<number, string>) => Promise<object>} deps.killThreat
 * @param {() => boolean} deps.isActive - the interview is still running
 * @param {(attempt: CloseAttempt) => void} [deps.onResult]
 * @param {() => number} [deps.now]
 * @param {boolean} [deps.enabled]
 * @param {number} [deps.maxAttempts]
 * @param {number} [deps.resetMs]
 */
function createLiveAppCloser({
  killApp,
  killThreat,
  isActive,
  onResult = () => {},
  now = Date.now,
  enabled = LIVE_AUTO_CLOSE,
  maxAttempts = LIVE_CLOSE_MAX_ATTEMPTS,
  resetMs = LIVE_CLOSE_RESET_MS,
}) {
  /** target → { attempts, lastSeenAt, inFlight } */
  const incidents = new Map();

  function close(target, run) {
    if (!enabled || !isActive()) {
      return null;
    }
    const t = now();
    let incident = incidents.get(target);
    if (!incident || t - incident.lastSeenAt > resetMs) {
      incident = { attempts: 0, lastSeenAt: t, inFlight: null };
      incidents.set(target, incident);
    }
    incident.lastSeenAt = t;
    if (incident.inFlight) {
      return incident.inFlight;
    }
    if (incident.attempts >= maxAttempts) {
      return null;
    }
    incident.attempts += 1;
    const attempt = incident.attempts;
    // Started straight away, so a tick right behind this one sees it in flight.
    incident.inFlight = new Promise((resolve) => resolve(run()))
      .catch((err) => ({ outcome: "spawn-error", error: err?.message || String(err) }))
      .then((result) => {
        incident.inFlight = null;
        try {
          onResult({ target, attempt, result: result || { outcome: "spawn-error" } });
        } catch {
          // a logging failure must not break closing
        }
        return result;
      });
    return incident.inFlight;
  }

  return {
    /** False when LIVE_AUTO_CLOSE is off: findings are still sent, nothing is closed. */
    enabled,

    /**
     * @param {string[]} names - blocklisted image names
     * @returns {Promise<object>[]} one per close started or joined
     */
    closeApps(names) {
      return [...new Set(names)]
        .map((name) => close(`app:${name}`, () => killApp(name)))
        .filter(Boolean);
    },

    /**
     * Agent threats the agent reported with a PID. Only those PIDs may be
     * killed, and only while they still run the reported image.
     * @param {{pid: number, process: string}[]} threats
     */
    closeThreats(threats) {
      const allowed = new Map();
      for (const t of threats) {
        if (Number.isInteger(t?.pid) && t.pid > 0 && typeof t.process === "string" && t.process) {
          allowed.set(t.pid, t.process.toLowerCase());
        }
      }
      return [...allowed]
        .map(([pid, name]) =>
          close(`pid:${pid}:${name}`, () => killThreat(pid, name, new Map(allowed)))
        )
        .filter(Boolean);
    },

    /** Forgets every incident; a close still running finishes on its own. */
    reset() {
      incidents.clear();
    },
  };
}

module.exports = { createLiveAppCloser };
