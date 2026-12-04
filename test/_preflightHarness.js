"use strict";

// Loads systemChecks against fake probes and a fake agent manager, so the
// preflight and its gate can be driven under plain Node.

const { EventEmitter } = require("node:events");
const { expectedAgentSource } = require("../src/shared/agentBuild");

const SYSTEM_CHECKS = require.resolve("../src/detector/systemChecks");
const STUBBED = {
  hdmi: require.resolve("../src/detector/hdmiDetector"),
  mirror: require.resolve("../src/detector/mirrorDetector"),
  agentClient: require.resolve("../src/detector/agentClient"),
  agentManager: require.resolve("../src/main/agentManager"),
  screenRecorder: require.resolve("../src/main/screenRecorder"),
  processKiller: require.resolve("../src/main/processKiller"),
  windowProbe: require.resolve("../src/detector/windowProbe"),
};
const ELECTRON = require.resolve("electron");

const CLEAN_AGENT = () => ({
  threats: [],
  safe_to_proceed: true,
  degraded: false,
  physical_monitors: 1,
  contract_version: 2,
  source_sha: expectedAgentSource() ?? undefined,
});

function defaults() {
  return {
    hdmi: async () => ({ detected: false, status: "clear", count: 1, monitors: [] }),
    processes: async () => ({ found: [], status: "clear" }),
    agentReady: async () => true,
    scan: async () => CLEAN_AGENT(),
    status: async () => CLEAN_AGENT(),
    blocked: false,
    restarts: 0,
    invalidations: 0,
    recordingOffsetMs: null,
    // Live close: every call is recorded, none touches a real process.
    kills: [],
    threatKills: [],
    kill: async () => ({ outcome: "closed" }),
    // image name → true (shows a window) | false (none) | null (can't tell)
    windows: {},
    health: { running: true, blocked: false, lastExit: null },
    runningTools: [],
  };
}

function stub(id, exports) {
  require.cache[id] = { id, filename: id, loaded: true, exports };
}

/**
 * @returns {{ checks: object, fake: object, screen: EventEmitter, agentEvents: EventEmitter,
 *   unload: () => void }}
 */
function loadSystemChecks() {
  const fake = defaults();
  const screen = new EventEmitter();
  const agentEvents = new EventEmitter();

  stub(STUBBED.hdmi, { detectHDMIWindows: () => fake.hdmi() });

  const checkProcesses = () => fake.processes();
  const detectMirroring = async () => {
    const r = await fake.processes();
    return r.status === "indeterminate"
      ? { detected: false, status: "indeterminate", details: { processes: [] } }
      : {
          detected: r.found.length > 0,
          status: r.found.length > 0 ? "violation" : "clear",
          details: { processes: r.found },
        };
  };
  detectMirroring.checkProcesses = checkProcesses;
  detectMirroring.findRunning = async (names) =>
    (fake.runningTools || []).filter((n) => names.includes(n));
  detectMirroring.invalidateProcessCache = () => {
    fake.invalidations += 1;
  };
  stub(STUBBED.mirror, detectMirroring);

  stub(STUBBED.agentClient, {
    pingAgent: async () => true,
    fetchAgentStatus: () => fake.status(),
    triggerAgentScan: () => fake.scan(),
    onProcessStarted: (listener) => {
      agentEvents.on("process_started", listener);
      return () => agentEvents.off("process_started", listener);
    },
  });
  stub(STUBBED.agentManager, {
    whenAgentReady: () => fake.agentReady(),
    isAgentReady: () => true,
    isAgentBlocked: () => fake.blocked,
    restartAgent: async () => {
      fake.restarts += 1;
      return true;
    },
    getAgentHealth: () => fake.health,
  });
  stub(STUBBED.screenRecorder, { getRecordingOffsetMs: () => fake.recordingOffsetMs });
  stub(STUBBED.processKiller, {
    killSingleProcess: (name) => {
      fake.kills.push(name);
      return fake.kill(name);
    },
    killThreatProcess: (pid, name, allowed) => {
      fake.threatKills.push({ pid, name, allowed });
      return fake.kill(name);
    },
  });
  stub(STUBBED.windowProbe, {
    hasVisibleWindow: async (name) => (name in fake.windows ? fake.windows[name] : true),
    invalidateWindowProbe: () => {},
  });
  stub(ELECTRON, { screen });

  delete require.cache[SYSTEM_CHECKS];
  const checks = require(SYSTEM_CHECKS);

  const unload = () => {
    checks.stopPreProceedMonitor();
    checks.resetState();
    delete require.cache[SYSTEM_CHECKS];
    delete require.cache[ELECTRON];
    for (const id of Object.values(STUBBED)) {
      delete require.cache[id];
    }
  };
  return { checks, fake, screen, agentEvents, unload };
}

function fakeWin() {
  const sent = [];
  return {
    sent,
    isDestroyed: () => false,
    webContents: { send: (channel, payload) => sent.push({ channel, payload }) },
  };
}

module.exports = { loadSystemChecks, fakeWin, CLEAN_AGENT };
