// Stable machine-readable codes for everything the security checks can flag.
// The pre-interview guard and the live interview detection both use these, and
// the interview site keys its copy and handling off them (docs/web-contract.md).

"use strict";

const CODE = Object.freeze({
  BLOCKED_APP: "blocked_app",
  AI_TOOL: "ai_tool",
  AI_SIGNAL: "ai_signal",
  OVERLAY: "overlay",
  RENAMED_APP: "renamed_app",
  EXTERNAL_DISPLAY: "external_display",
  MIRRORED_DISPLAY: "mirrored_display",
  REMOTE_SESSION: "remote_session",
  VIRTUAL_MACHINE: "virtual_machine",
  VIRTUAL_CAMERA: "virtual_camera",
  SUSPICIOUS_ACTIVITY: "suspicious_activity",
  AGENT_UNREACHABLE: "agent_unreachable",
  CHECK_UNVERIFIED: "check_unverified",
  WINDOW_MINIMIZE: "window_minimize",
  FULLSCREEN_EXIT: "fullscreen_exit",
  CLOSE_ATTEMPT: "close_attempt",
  FOCUS_LOST: "focus_lost",
  VIRTUAL_DESKTOP: "virtual_desktop",
  LAUNCH_LINK: "launch_link",
});

const ALL_CODES = new Set(Object.values(CODE));

// Never hard blocks: the site decides. Extra displays, blocked apps and the
// agent's app findings are strikes on its own limit (the app closes what it can,
// see liveAppCloser.js), and leaving the window is already struck by the site's
// own focus tracking. The rest can happen without the candidate doing anything
// (our own checks failing, Windows changing the window, a late launch link), so
// the site only logs them.
const STRIKE_CODES = new Set([
  CODE.BLOCKED_APP,
  CODE.AI_TOOL,
  CODE.AI_SIGNAL,
  CODE.RENAMED_APP,
  CODE.REMOTE_SESSION,
  CODE.VIRTUAL_MACHINE,
  CODE.EXTERNAL_DISPLAY,
  CODE.MIRRORED_DISPLAY,
  CODE.FOCUS_LOST,
  CODE.VIRTUAL_DESKTOP,
  // The agent is ours: an outage is restarted and logged, never a strike.
  CODE.AGENT_UNREACHABLE,
  CODE.CHECK_UNVERIFIED,
  // The window can't be minimized or leave kiosk fullscreen by the candidate's
  // hand; Windows does it (display changes), and the app puts it back.
  CODE.WINDOW_MINIMIZE,
  CODE.FULLSCREEN_EXIT,
  CODE.LAUNCH_LINK,
]);

// Agent threats that are a process the app can close during the interview.
const CLOSABLE_THREAT_CODES = new Set([CODE.AI_TOOL, CODE.RENAMED_APP]);

// What the site and the backend are told about an agent threat. The agent's own
// detail can hold file paths, window titles and IP addresses, so it stays local.
const THREAT_EVENTS = {
  [CODE.AI_TOOL]: "AI tool detected",
  [CODE.AI_SIGNAL]: "AI service activity detected",
  [CODE.OVERLAY]: "See-through overlay window detected",
  [CODE.RENAMED_APP]: "Renamed blocked app detected",
  [CODE.REMOTE_SESSION]: "Remote desktop session detected",
  [CODE.VIRTUAL_MACHINE]: "Virtual machine detected",
  [CODE.VIRTUAL_CAMERA]: "Virtual camera detected",
  [CODE.SUSPICIOUS_ACTIVITY]: "Suspicious activity detected",
};

const THREAT_CODES = {
  ai_cheating_tool: CODE.AI_TOOL,
  // A window title or a connection that looks like an AI service. Background
  // software can cause either, so the site warns before it strikes.
  suspicious_window_title: CODE.AI_SIGNAL,
  suspicious_network: CODE.AI_SIGNAL,
  transparent_overlay: CODE.OVERLAY,
  renamed_blocked_app: CODE.RENAMED_APP,
  remote_session: CODE.REMOTE_SESSION,
  virtual_machine: CODE.VIRTUAL_MACHINE,
  virtual_camera: CODE.VIRTUAL_CAMERA,
};

/** @param {{type?: string}|null|undefined} threat - one agent threat row */
function codeForThreat(threat) {
  return THREAT_CODES[threat?.type] || CODE.SUSPICIOUS_ACTIVITY;
}

/** @param {string} category - a blocklist category (meeting, screen, wireless, browser, ai) */
function codeForProcessCategory(category) {
  return category === "ai" ? CODE.AI_TOOL : CODE.BLOCKED_APP;
}

function isKnownCode(code) {
  return ALL_CODES.has(code);
}

function isStrikeCode(code) {
  return STRIKE_CODES.has(code);
}

function isClosableThreatCode(code) {
  return CLOSABLE_THREAT_CODES.has(code);
}

/**
 * @param {string} code - a threat's code
 * @param {string[]} [apps] - display names
 * @returns {string} e.g. "AI tool detected: parakeetai-desktop"
 */
function threatEvent(code, apps = []) {
  const base = THREAT_EVENTS[code] || THREAT_EVENTS[CODE.SUSPICIOUS_ACTIVITY];
  const names = [...new Set(apps.filter(Boolean))];
  return names.length > 0 ? `${base}: ${names.join(", ")}` : base;
}

module.exports = {
  CODE,
  codeForThreat,
  codeForProcessCategory,
  isKnownCode,
  isStrikeCode,
  isClosableThreatCode,
  threatEvent,
};
