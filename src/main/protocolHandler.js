/**
 * Owns everything related to the `letshyre://` custom deep-link protocol:
 *   - Parsing URL parameters
 *   - Building the interview URL
 *   - Handling incoming protocol activations (new launches + second instances)
 *
 * State (currentInterviewUrl, currentAccessToken) is managed here and
 * read by windowManager and ipcHandlers via the exported getters.
 */

"use strict";

const logger = require("./logger");
const localeManager = require("./localeManager");
const { INTERVIEW_BASE_URL } = require("../shared/constants");
const { CODE } = require("../shared/violationCodes");

let currentInterviewUrl = INTERVIEW_BASE_URL;
let currentAccessToken = null;

/**
 * Parses a letshyre:// deep-link URL and extracts access/refresh tokens.
 * @param {string} url
 * @returns {{ accessToken: string|null, refreshToken: string|null }}
 */
function getParams(url) {
  try {
    const parsed = new URL(url);
    return {
      accessToken: parsed.searchParams.get("ac"),
      refreshToken: parsed.searchParams.get("rc"),
    };
  } catch (err) {
    logger.warn("[protocol] URL parse error:", err.message);
    return { accessToken: null, refreshToken: null };
  }
}

/**
 * Builds the fully-qualified interview URL from extracted params.
 * @param {{ accessToken: string|null, refreshToken: string|null }} params
 * @returns {string}
 */
function buildInterviewUrl(params) {
  let url = INTERVIEW_BASE_URL;
  if (params.accessToken) {
    url += `?ac=${encodeURIComponent(params.accessToken)}`;
    if (params.refreshToken) {
      url += `&rc=${encodeURIComponent(params.refreshToken)}`;
    }
  }
  return url;
}

/**
 * Handles an incoming letshyre:// deep-link.
 * Before the interview it updates the target; during one it is ignored and logged.
 *
 * @param {string} url - The full letshyre:// URL
 * @param {Electron.BrowserWindow | null} win - Current window reference
 * @param {boolean} isInterviewActive - Whether an interview session is active
 * @param {(event: string, severity: string, meta?: {code?: string}) => void} onViolation
 */
function handleIncomingProtocol(url, win, isInterviewActive, onViolation) {
  if (isInterviewActive) {
    // A late or repeated launch from the browser, not something the candidate
    // did in the interview: the running interview is left exactly as it is
    // (no new session, no reload) and the link is only logged.
    logger.warn("[protocol] launch link ignored during an active interview");
    onViolation("Launch link ignored during the interview", "medium", { code: CODE.LAUNCH_LINK });
    if (win && !win.isDestroyed?.()) {
      win.focus();
    }
    return;
  }

  const params = getParams(url);
  currentAccessToken = params.accessToken || null;
  currentInterviewUrl = buildInterviewUrl(params);

  if (!win) {
    return;
  }

  if (win.isMinimized()) {
    win.restore();
  }
  win.focus();
  // Still in preflight — silently update the target URL.
  logger.info("[protocol] updated target interview URL:", currentInterviewUrl);
}

/**
 * Returns the interview URL with the candidate's current locale attached as
 * `lang`. Resolved lazily on every call — rather than baked in when the URL
 * is built — because the language-selection page is shown *after*
 * setInterviewSession() runs, so the locale the candidate ends up choosing
 * doesn't exist yet at build time.
 * @returns {string}
 */
function getCurrentInterviewUrl() {
  try {
    const url = new URL(currentInterviewUrl);
    url.searchParams.set("lang", localeManager.getPreferred());
    return url.toString();
  } catch (err) {
    logger.warn("[protocol] could not attach lang to interview URL:", err.message);
    return currentInterviewUrl; // fail open — never block the interview over a query param
  }
}

function getCurrentAccessToken() {
  return currentAccessToken;
}

/**
 * Sets the interview session from already-obtained tokens (the login flow).
 * Reuses buildInterviewUrl so the interview opens with ?ac=&rc= exactly as the
 * deep-link path did — the downstream preflight → lockdown → interview flow is
 * unchanged.
 * @param {string} accessToken
 * @param {string} refreshToken
 */
function setInterviewSession(accessToken, refreshToken) {
  currentAccessToken = accessToken || null;
  currentInterviewUrl = buildInterviewUrl({ accessToken, refreshToken });
  logger.info("[protocol] interview session set from login tokens");
}

/**
 * Resets the interview session state on logout so a previous account's token or
 * interview URL can't be reused. The next START_INTERVIEW rebuilds it from the
 * new login's tokens.
 */
function resetInterviewSession() {
  currentAccessToken = null;
  currentInterviewUrl = INTERVIEW_BASE_URL;
  logger.info("[protocol] interview session reset on logout");
}

/**
 * Applies a deep-link URL from argv on initial Windows launch.
 * @param {string[]} argv
 */
function applyArgvDeepLink(argv) {
  const url = argv.find((arg) => arg.startsWith("letshyre://"));
  if (!url) {
    return;
  }
  const params = getParams(url);
  currentAccessToken = params.accessToken || null;
  currentInterviewUrl = buildInterviewUrl(params);
  logger.info("[protocol] applied deep-link from argv:", currentInterviewUrl);
}

module.exports = {
  handleIncomingProtocol,
  applyArgvDeepLink,
  setInterviewSession,
  resetInterviewSession,
  getCurrentInterviewUrl,
  getCurrentAccessToken,
};
