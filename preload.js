/**
 * Renderer context bridge. sandbox:true leaves only require("electron"), so the
 * channel names below mirror src/shared/constants.js IPC by hand.
 */

/* eslint-env browser */
"use strict";

const { contextBridge, ipcRenderer } = require("electron");

const IPC = {
  // App control
  QUIT_APP: "quit-app",
  RECHECK_SYSTEM: "recheck-system",

  // Auth
  AUTH_LOGIN: "auth-login",
  AUTH_LOGOUT: "auth-logout",
  GET_AUTH_USER: "get-auth-user",
  GET_CANDIDATE_PROFILE: "get-candidate-profile",

  // Permissions page: preflight Proceed → main loads permissions.html
  LOAD_PERMISSIONS_PAGE: "load-permissions-page",
  BACK_TO_PERMISSIONS: "back-to-permissions",

  // Identity verification page
  LOAD_IDENTITY_VERIFICATION: "load-identity-verification",
  SUBMIT_VOICE_SAMPLE: "submit-voice-sample",
  SUBMIT_FACE_VERIFICATION: "submit-face-verification",

  // Role selection page
  LOAD_ROLE_SELECTION: "load-role-selection",
  SUBMIT_ROLE: "submit-role",

  // Interview rules page
  LOAD_INTERVIEW_RULES: "load-interview-rules",
  GET_INTERVIEW_RULES: "get-interview-rules",

  // Back navigation
  LOAD_DASHBOARD: "load-dashboard",
  LOAD_SECURITY_CHECK: "load-security-check",
  LOAD_LANGUAGE_SELECTION: "load-language-selection",
  LOAD_HOW_IT_WORKS: "load-how-it-works",
  RETRY_INTERVIEW: "retry-interview",

  // Image proxy: main fetches CDN image → base64 data URL (bypasses renderer CSP)
  FETCH_PROFILE_IMAGE: "fetch-profile-image",

  // Dashboard → security check
  START_INTERVIEW: "start-interview",
  START_PRACTICE_CHECK: "start-practice-check",

  // Preflight
  RUN_PREFLIGHT: "run-preflight-scans",

  // Interview flow
  PROCEED_TO_INTERVIEW: "proceed-to-interview",

  // Process management
  KILL_BLOCKED_APP: "kill-blocked-app",
  KILL_ALL_BLOCKED_APPS: "kill-all-blocked-apps",
  KILL_BLOCKED_APP_ELEVATED: "kill-blocked-app-elevated",
  CAN_ELEVATE: "can-elevate",
  KILL_THREAT_PROCESS: "kill-threat-process",

  // Support link
  GET_SUPPORT_INFO: "get-support-info",
  OPEN_SUPPORT: "open-support",
  GET_SUPPORT_CONTACT: "get-support-contact",

  // Auto-updater — push events (main → renderer)
  PUSH_UPDATE_AVAILABLE: "push-update-available",
  PUSH_UPDATE_DOWNLOADED: "push-update-downloaded",
  PUSH_UPDATE_PROGRESS: "push-update-progress",
  PUSH_UPDATE_ERROR: "push-update-error",
  PUSH_UPDATE_STATE: "push-update-state",

  // Auto-updater — invoke (renderer → main)
  INSTALL_UPDATE: "install-update",
  GET_UPDATE_STATE: "get-update-state",

  // App version (renderer invoke → main)
  GET_APP_VERSION: "get-app-version",

  // Audit trail
  GET_AUDIT_LOG: "get-audit-log",

  // Soft-violation warning push (main → renderer)
  PUSH_WARNING: "push-warning",

  // Per-step preflight progress push (main → renderer)
  PREFLIGHT_PROGRESS: "preflight-progress",

  // Preflight UX: allow user to minimize to manage other apps manually
  MINIMIZE_WINDOW: "minimize-window",

  // Violation bridge: main → renderer push during active interview
  PUSH_VIOLATION: "push-violation",

  // Interview session end: website → main
  INTERVIEW_COMPLETE: "interview-complete",

  // Scorecard "View Dashboard" button: website → main
  VIEW_DASHBOARD: "view-dashboard",

  // The site could not start the interview: website → main
  ABORT_INTERVIEW: "abort-interview",

  // Violation acknowledgement: website → main
  ACK_VIOLATION: "ack-violation",

  // App list
  GET_APP_LIST: "get-app-list",

  // Pre-proceed watcher: main → renderer push — real-time blocked-app status
  PUSH_PRE_PROCEED_STATUS: "push-pre-proceed-status",

  GET_GUARD_STATUS: "get-guard-status",
  RECHECK_GUARD: "recheck-guard",
  PUSH_GUARD_STATUS: "push-guard-status",

  // Identity verification → main: store captured photo for sessionStorage injection
  STORE_CANDIDATE_PHOTO: "store-candidate-photo",

  // Screen recording / proctoring
  PROCTORING_START: "proctoring-start",
  PROCTORING_STOP: "proctoring-stop",
  PROCTORING_LOG_SUBMIT: "proctoring-log-submit",
  SUBMIT_PENDING: "submit-pending",
  SUBMIT_SETTLED: "submit-settled",
  PUSH_PROCTORING_STARTED: "push-proctoring-started",
  PUSH_PROCTORING_ERROR: "push-proctoring-error",

  DEV_SIMULATE_VIOLATION: "dev-simulate-violation",

  // Localization
  GET_LOCALE: "get-locale",
  SET_LOCALE: "set-locale",
  GET_TRANSLATIONS: "get-translations",
  GET_SUPPORTED_LOCALES: "get-supported-locales",
  GET_I18N_BOOTSTRAP: "get-i18n-bootstrap",
  LOCALE_CHANGED: "locale-changed",
};

const ALLOWED_SEND_CHANNELS = [
  IPC.QUIT_APP,
  IPC.RECHECK_SYSTEM,
  IPC.INSTALL_UPDATE,
  IPC.MINIMIZE_WINDOW,
  IPC.START_INTERVIEW,
  IPC.START_PRACTICE_CHECK,
  IPC.INTERVIEW_COMPLETE,
  IPC.ACK_VIOLATION,
  IPC.BACK_TO_PERMISSIONS,
  IPC.LOAD_DASHBOARD,
  IPC.VIEW_DASHBOARD,
  IPC.ABORT_INTERVIEW,
  IPC.LOAD_SECURITY_CHECK,
  IPC.LOAD_LANGUAGE_SELECTION,
  IPC.LOAD_HOW_IT_WORKS,
  IPC.RETRY_INTERVIEW,
  IPC.PROCTORING_STOP,
  IPC.SUBMIT_PENDING,
  IPC.SUBMIT_SETTLED,
  IPC.OPEN_SUPPORT,
];

const ALLOWED_INVOKE_CHANNELS = [
  IPC.LOAD_PERMISSIONS_PAGE,
  IPC.LOAD_IDENTITY_VERIFICATION,
  IPC.LOAD_ROLE_SELECTION,
  IPC.LOAD_INTERVIEW_RULES,
  IPC.GET_INTERVIEW_RULES,
  IPC.PROCEED_TO_INTERVIEW,
  IPC.GET_GUARD_STATUS,
  IPC.RECHECK_GUARD,
  IPC.RUN_PREFLIGHT,
  IPC.KILL_BLOCKED_APP,
  IPC.KILL_ALL_BLOCKED_APPS,
  IPC.KILL_BLOCKED_APP_ELEVATED,
  IPC.KILL_THREAT_PROCESS,
  IPC.CAN_ELEVATE,
  IPC.GET_SUPPORT_INFO,
  IPC.GET_SUPPORT_CONTACT,
  IPC.GET_AUDIT_LOG,
  IPC.GET_APP_LIST,
  IPC.GET_APP_VERSION,
  IPC.GET_UPDATE_STATE,
  IPC.AUTH_LOGIN,
  IPC.AUTH_LOGOUT,
  IPC.GET_AUTH_USER,
  IPC.GET_CANDIDATE_PROFILE,
  IPC.SUBMIT_VOICE_SAMPLE,
  IPC.SUBMIT_FACE_VERIFICATION,
  IPC.FETCH_PROFILE_IMAGE,
  IPC.SUBMIT_ROLE,
  IPC.STORE_CANDIDATE_PHOTO,
  IPC.PROCTORING_START,
  IPC.PROCTORING_LOG_SUBMIT,
  IPC.DEV_SIMULATE_VIOLATION,
  IPC.GET_LOCALE,
  IPC.SET_LOCALE,
  IPC.GET_TRANSLATIONS,
  IPC.GET_SUPPORTED_LOCALES,
  IPC.GET_I18N_BOOTSTRAP,
];

const ALLOWED_RECEIVE_CHANNELS = [
  IPC.PUSH_UPDATE_AVAILABLE,
  IPC.PUSH_UPDATE_DOWNLOADED,
  IPC.PUSH_UPDATE_PROGRESS,
  IPC.PUSH_UPDATE_ERROR,
  IPC.PUSH_UPDATE_STATE,
  IPC.PUSH_WARNING,
  IPC.PREFLIGHT_PROGRESS,
  IPC.PUSH_VIOLATION,
  IPC.PUSH_PRE_PROCEED_STATUS,
  IPC.PUSH_GUARD_STATUS,
  IPC.PUSH_PROCTORING_STARTED,
  IPC.PUSH_PROCTORING_ERROR,
  IPC.LOCALE_CHANGED,
];

function safeSend(channel, ...args) {
  if (ALLOWED_SEND_CHANNELS.includes(channel)) {
    ipcRenderer.send(channel, ...args);
  }
}

function safeInvoke(channel, ...args) {
  if (ALLOWED_INVOKE_CHANNELS.includes(channel)) {
    return ipcRenderer.invoke(channel, ...args);
  }
  return Promise.reject(new Error(`Channel not allowed: ${channel}`));
}

function safeOn(channel, callback) {
  if (ALLOWED_RECEIVE_CHANNELS.includes(channel)) {
    ipcRenderer.on(channel, callback);
  }
}

// One tracked listener per channel, so re-subscribing replaces instead of stacking.
let _preflightProgressHandler = null;
let _violationHandler = null;
let _guardStatusHandler = null;

let _updateAvailableHandler = null;
let _updateDownloadedHandler = null;
let _updateProgressHandler = null;
let _updateErrorHandler = null;
let _updateStateHandler = null;
let _warningHandler = null;

contextBridge.exposeInMainWorld("electronAPI", {
  /**
   * Log in. Tokens stay in the main process; this resolves with display-safe
   * fields only. @returns {Promise<{success:boolean, message:string, user?:object}>}
   */
  login: (email, password) => safeInvoke(IPC.AUTH_LOGIN, { email, password }),

  /** Log out (clears the main-process session). */
  logout: () => safeInvoke(IPC.AUTH_LOGOUT),

  /** Get the logged-in user's display-safe fields (or null). */
  getAuthUser: () => safeInvoke(IPC.GET_AUTH_USER),

  /**
   * Fetch the full candidate profile from the API (name, photo, interview
   * attempts, phone, role). Performs automatic token refresh on 401.
   * Returns display-safe fields only — tokens never leave main.
   * @returns {Promise<{ success: boolean, data?: object, message?: string }>}
   */
  getCandidateProfile: () => safeInvoke(IPC.GET_CANDIDATE_PROFILE),

  /** Dashboard "Take Interview": hand the session to the security check. */
  startInterview: () => safeSend(IPC.START_INTERVIEW),

  /** Dashboard "Check my computer": the security check alone, ending back on the dashboard. */
  startPracticeCheck: () => safeSend(IPC.START_PRACTICE_CHECK),

  /** Security check Continue. Resolves {ok:false, reason} when main refuses. */
  loadPermissionsPage: () => safeInvoke(IPC.LOAD_PERMISSIONS_PAGE),
  backToPermissions: () => safeSend(IPC.BACK_TO_PERMISSIONS),

  /** Permissions → identity verification. Resolves {ok:false, reason, guard} when main refuses. */
  loadIdentityVerification: () => safeInvoke(IPC.LOAD_IDENTITY_VERIFICATION),

  /** Identity verification → role selection. Resolves {ok:false, reason, guard} when main refuses. */
  loadRoleSelection: () => safeInvoke(IPC.LOAD_ROLE_SELECTION),

  /** Role selection → interview rules, carrying the role decision. Resolves {ok:false, reason, guard} when main refuses. */
  loadInterviewRules: (roleSelection) => safeInvoke(IPC.LOAD_INTERVIEW_RULES, roleSelection),

  /** The limits the interview site publishes: {ok:true, rules} or {ok:false}. */
  getInterviewRules: () => safeInvoke(IPC.GET_INTERVIEW_RULES),

  /** Current guard state on the steps after the security check. */
  getSecurityGuardStatus: () => safeInvoke(IPC.GET_GUARD_STATUS),

  /** Runs a fresh guard check now and resolves with the resulting state. */
  recheckSecurityGuard: () => safeInvoke(IPC.RECHECK_GUARD),

  /** @param {(state: object) => void} callback - every guard state change */
  onSecurityGuardStatus: (callback) => {
    if (_guardStatusHandler) {
      ipcRenderer.removeListener(IPC.PUSH_GUARD_STATUS, _guardStatusHandler);
    }
    _guardStatusHandler = (_e, state) => callback(state);
    safeOn(IPC.PUSH_GUARD_STATUS, _guardStatusHandler);
  },
  removeSecurityGuardStatusListener: () => {
    if (_guardStatusHandler) {
      ipcRenderer.removeListener(IPC.PUSH_GUARD_STATUS, _guardStatusHandler);
      _guardStatusHandler = null;
    }
  },

  /** Open the how-it-works informational page (login and dashboard). */
  loadHowItWorks: () => safeSend(IPC.LOAD_HOW_IT_WORKS),
  retryInterview: () => safeSend(IPC.RETRY_INTERVIEW),

  /** Back: navigate to dashboard (from security check). */
  loadDashboard: () => safeSend(IPC.LOAD_DASHBOARD),

  viewDashboard: () => safeSend(IPC.VIEW_DASHBOARD),

  /**
   * The interview could not start. Lifts the lockdown and goes back to the
   * dashboard; refused once the interview is running.
   * @param {string} reason e.g. "attempts-exhausted", "start-failed"
   */
  abortInterview: (reason) => safeSend(IPC.ABORT_INTERVIEW, { reason }),

  /** Back: navigate to security check (from permissions page). */
  loadSecurityCheck: () => safeSend(IPC.LOAD_SECURITY_CHECK),

  /**
   * Back: navigate to language selection (from security check). Main routes
   * this straight to the dashboard when only one locale is available, so the
   * skipped page is never shown as a dead end.
   */
  loadLanguageSelection: () => safeSend(IPC.LOAD_LANGUAGE_SELECTION),

  /**
   * Submit a role string; main POSTs to skills_for_role API with Bearer token.
   * @param {string} role
   * @returns {Promise<{ ok: boolean, data?: { needs_clarification: boolean, suggestions?: string[], skills?: string[] }, error?: string }>}
   */
  submitRole: (role) => safeInvoke(IPC.SUBMIT_ROLE, role),

  /**
   * Fetch an external image via the main process and return it as a base64
   * data URL. Use this instead of img.src = url to avoid CSP violations when
   * the image is hosted on S3 / CDN domains not in the renderer's img-src.
   * @param {string} url
   * @returns {Promise<{ ok: boolean, dataUrl?: string, error?: string }>}
   */
  fetchProfileImage: (url) => safeInvoke(IPC.FETCH_PROFILE_IMAGE, url),

  /**
   * Submit a voice recording blob. The Uint8Array is sent to main which
   * handles the multipart POST with the Bearer token.
   * @param {Uint8Array} uint8Array
   * @param {string} mimeType
   * @param {{ locale?: string, statementText?: string }} [meta] — active locale
   *   and the exact attestation text shown, so backend STT/voice-match uses
   *   the right language model.
   */
  submitVoiceSample: (uint8Array, mimeType, meta) =>
    safeInvoke(IPC.SUBMIT_VOICE_SAMPLE, uint8Array, mimeType, meta),

  /**
   * Submit a captured photo (canvas dataURL) for face verification.
   * Main process decodes the base64, builds multipart, POSTs with Bearer token.
   * @param {string} dataUrl
   */
  submitFaceVerification: (dataUrl) => safeInvoke(IPC.SUBMIT_FACE_VERIFICATION, dataUrl),

  /**
   * Store the verified photo from identity-verification.html in the main
   * process so it can be injected into the interview SPA sessionStorage before
   * React boots (via webContents.executeJavaScript on dom-ready).
   * @param {string} dataUrl — base64 data URL
   */
  storeCandidatePhoto: (dataUrl) => safeInvoke(IPC.STORE_CANDIDATE_PHOTO, dataUrl),

  // ── App control
  /** Quit the application. */
  quitApp: () => safeSend(IPC.QUIT_APP),

  /** Reload the preflight screen and reset detection state. */
  recheckSystem: () => safeSend(IPC.RECHECK_SYSTEM),

  /**
   * Minimize the window so the user can manually close apps flagged by the
   * preflight scan. Only works during requirements/preflight — ignored during
   * active interview (window lock takes precedence).
   */
  minimizeWindow: () => safeSend(IPC.MINIMIZE_WINDOW),

  // ── Preflight
  /**
   * Runs the security check. `token` ([A-Za-z0-9-], up to 64 chars) is echoed on
   * every progress event and on the result, so a stale scan's events can be dropped.
   * @param {string} token
   */
  runPreflight: (token) => safeInvoke(IPC.RUN_PREFLIGHT, token),

  // ── Interview flow
  /** Start Interview on the rules page: lock down and load the interview. Resolves {ok:false, reason, guard} when main refuses.
   *  payload: { rulesAccepted: boolean } */
  proceedToInterview: (payload) => safeInvoke(IPC.PROCEED_TO_INTERVIEW, payload),

  /**
   * Force-terminate a single blocked process.
   * @param {string} processName
   */
  killProcess: (processName) => safeInvoke(IPC.KILL_BLOCKED_APP, processName),

  /**
   * Force-terminate multiple blocked processes at once.
   * @param {string[]} processNames
   */
  killAllProcesses: (processNames) => safeInvoke(IPC.KILL_ALL_BLOCKED_APPS, processNames),

  /** can the current user actually satisfy an elevation prompt?
   *  False for standard users, so the UI can withhold an offer that would
   *  only produce a credential dialog they cannot complete. */
  canElevate: () => safeInvoke(IPC.CAN_ELEVATE),

  /** explicit, user-initiated elevated retry. Shows a system consent
   *  prompt, so main refuses it outright during an active interview. */
  killProcessElevated: (processName) => safeInvoke(IPC.KILL_BLOCKED_APP_ELEVATED, processName),

  /**
   * Kill one process the agent reported as a threat. Main only acts on a PID from
   * the latest scan that still runs `processName`.
   * @param {number} pid
   * @param {string} processName
   * @returns {Promise<{ processName: string, success: boolean, outcome: string, pid: number }>}
   */
  killThreatProcess: (pid, processName) => safeInvoke(IPC.KILL_THREAT_PROCESS, pid, processName),

  /**
   * Local pages: whether a support link is configured.
   * @returns {Promise<{ available: boolean }>}
   */
  getSupportInfo: () => safeInvoke(IPC.GET_SUPPORT_INFO),

  /**
   * Interview site: where to send the candidate for help. url and email are null when not configured.
   * @returns {Promise<{ url: string|null, email: string|null }>}
   */
  getSupportContact: () => safeInvoke(IPC.GET_SUPPORT_CONTACT),

  /** Opens the configured support link in the default browser. */
  openSupport: () => safeSend(IPC.OPEN_SUPPORT),

  // ── Auto-updater
  /**
   * Subscribe to update-available events from the main process.
   * @param {(data: { version: string }) => void} callback
   */
  onUpdateAvailable: (callback) => {
    if (_updateAvailableHandler) {
      ipcRenderer.removeListener(IPC.PUSH_UPDATE_AVAILABLE, _updateAvailableHandler);
    }
    _updateAvailableHandler = (_event, data) => callback(data);
    safeOn(IPC.PUSH_UPDATE_AVAILABLE, _updateAvailableHandler);
  },
  removeUpdateAvailableListener: () => {
    if (_updateAvailableHandler) {
      ipcRenderer.removeListener(IPC.PUSH_UPDATE_AVAILABLE, _updateAvailableHandler);
      _updateAvailableHandler = null;
    }
  },

  /**
   * Subscribe to update-downloaded events (update ready to install).
   * @param {(data: { version: string }) => void} callback
   */
  onUpdateDownloaded: (callback) => {
    if (_updateDownloadedHandler) {
      ipcRenderer.removeListener(IPC.PUSH_UPDATE_DOWNLOADED, _updateDownloadedHandler);
    }
    _updateDownloadedHandler = (_event, data) => callback(data);
    safeOn(IPC.PUSH_UPDATE_DOWNLOADED, _updateDownloadedHandler);
  },
  removeUpdateDownloadedListener: () => {
    if (_updateDownloadedHandler) {
      ipcRenderer.removeListener(IPC.PUSH_UPDATE_DOWNLOADED, _updateDownloadedHandler);
      _updateDownloadedHandler = null;
    }
  },

  /** Quit the app and silently install the downloaded update (ignored during an interview). */
  installUpdate: () => safeSend(IPC.INSTALL_UPDATE),

  /** Pull the current updater snapshot to recover any events missed before listeners attached. */
  getUpdateState: () => safeInvoke(IPC.GET_UPDATE_STATE),

  /**
   * Subscribe to download-progress events.
   * @param {(data: { percent: number, bytesPerSecond?: number }) => void} callback
   */
  onUpdateProgress: (callback) => {
    if (_updateProgressHandler) {
      ipcRenderer.removeListener(IPC.PUSH_UPDATE_PROGRESS, _updateProgressHandler);
    }
    _updateProgressHandler = (_event, data) => callback(data);
    safeOn(IPC.PUSH_UPDATE_PROGRESS, _updateProgressHandler);
  },

  /**
   * Subscribe to updater error events.
   * @param {(data: { error: string }) => void} callback
   */
  onUpdateError: (callback) => {
    if (_updateErrorHandler) {
      ipcRenderer.removeListener(IPC.PUSH_UPDATE_ERROR, _updateErrorHandler);
    }
    _updateErrorHandler = (_event, data) => callback(data);
    safeOn(IPC.PUSH_UPDATE_ERROR, _updateErrorHandler);
  },

  /**
   * Subscribe to coarse updater state changes (idle/checking/available/
   * downloading/downloaded/error).
   * @param {(data: { state: string, version?: string|null }) => void} callback
   */
  onUpdateState: (callback) => {
    if (_updateStateHandler) {
      ipcRenderer.removeListener(IPC.PUSH_UPDATE_STATE, _updateStateHandler);
    }
    _updateStateHandler = (_event, data) => callback(data);
    safeOn(IPC.PUSH_UPDATE_STATE, _updateStateHandler);
  },

  /** Returns the running application version string. */
  getAppVersion: () => safeInvoke(IPC.GET_APP_VERSION),

  // ── Audit trail
  /** Fetch the full in-memory session audit log. */
  getAuditLog: () => safeInvoke(IPC.GET_AUDIT_LOG),

  /**
   * Subscribe to preflight progress: one verdict (or agent phase) per event,
   * each carrying the scan's `token`. Replaces any previous listener.
   * @param {(data: object) => void} callback
   */
  onPreflightProgress: (callback) => {
    if (_preflightProgressHandler) {
      ipcRenderer.removeListener(IPC.PREFLIGHT_PROGRESS, _preflightProgressHandler);
    }
    _preflightProgressHandler = (_event, data) => callback(data);
    safeOn(IPC.PREFLIGHT_PROGRESS, _preflightProgressHandler);
  },

  /** Remove the preflight progress listener. */
  removePreflightProgressListener: () => {
    if (_preflightProgressHandler) {
      ipcRenderer.removeListener(IPC.PREFLIGHT_PROGRESS, _preflightProgressHandler);
      _preflightProgressHandler = null;
    }
  },

  /**
   * Subscribe to soft-violation warning pushes from the main process.
   * @param {(data: { message: string, severity: string }) => void} callback
   */
  onWarning: (callback) => {
    if (_warningHandler) {
      ipcRenderer.removeListener(IPC.PUSH_WARNING, _warningHandler);
    }
    _warningHandler = (_event, data) => callback(data);
    safeOn(IPC.PUSH_WARNING, _warningHandler);
  },
  removeWarningListener: () => {
    if (_warningHandler) {
      ipcRenderer.removeListener(IPC.PUSH_WARNING, _warningHandler);
      _warningHandler = null;
    }
  },

  /**
   * Register a callback to receive ALL violation events pushed from the
   * Electron main process during an active interview session.
   *
   * The payload shape:
   *   { event, severity, count, isHardBlock, source, timestamp }
   *
   * isHardBlock: true  → terminate session (website decides UI)
   * isHardBlock: false → show warning toast (interview continues)
   *
   * Safe to call multiple times (e.g. React re-render) — previous listener
   * is removed before the new one is registered to prevent duplicates.
   *
   * @param {(payload: object) => void} callback
   */
  onViolation: (callback) => {
    if (_violationHandler) {
      ipcRenderer.removeListener(IPC.PUSH_VIOLATION, _violationHandler);
    }
    _violationHandler = (_, payload) => callback(payload);
    safeOn(IPC.PUSH_VIOLATION, _violationHandler);
  },

  /**
   * Unregister the violation listener.
   * Call this on component unmount or session end to avoid memory leaks.
   */
  removeViolationListener: () => {
    if (_violationHandler) {
      ipcRenderer.removeListener(IPC.PUSH_VIOLATION, _violationHandler);
      _violationHandler = null;
    }
  },

  /**
   * Call first thing in the onViolation handler, with the payload's id.
   * Unacknowledged violations are sent again, since the page probably missed them.
   * Without an id, everything pending is acknowledged.
   * @param {string} [id]
   */
  acknowledgeViolation: (id) =>
    safeSend(IPC.ACK_VIOLATION, typeof id === "string" ? { id: id.slice(0, 64) } : undefined),

  /**
   * Signal to Electron that the interview session has ended.
   * Electron will exit kiosk mode and restore close / minimize access.
   *
   * Safe to call in a regular browser — no-ops if electronAPI is unavailable.
   *
   * @param {"completed"|"auto-submitted"|"terminated"|"expired"} reason
   */
  interviewComplete: (reason) => safeSend(IPC.INTERVIEW_COMPLETE, { reason }),

  getAppList: () => safeInvoke(IPC.GET_APP_LIST),

  //Screen recording / proctoring
  /**
   * Tell Electron to start screen + mic recording and upload chunks to the backend.
   * Call this when the interview session begins.
   * @param {{ sessionId?: string, interviewId?: string }} meta
   * @returns {Promise<{ ok: boolean, error?: string }>}
   */
  startProctoring: (meta) => safeInvoke(IPC.PROCTORING_START, meta || {}),

  /**
   * Tell Electron to stop recording. The final chunk is flushed before the
   * recorder window closes.
   */
  stopProctoring: () => safeSend(IPC.PROCTORING_STOP),

  /**
   * Hand the finished proctoring log batch to the app, exactly as it would be
   * POSTed. The app keeps it on disk and delivers it, retrying across restarts,
   * so the site must not send it itself once this resolves `{ ok: true }`.
   * @param {object} batch
   * @param {string} [token] - the page's current access token
   * @returns {Promise<{ ok: boolean, error?: string }>}
   */
  submitProctoringLog: (batch, token) => safeInvoke(IPC.PROCTORING_LOG_SUBMIT, { batch, token }),

  /**
   * An auto-submit has started. The app holds a copy and sends it only if the
   * window closes, or the app restarts, before submitSettled.
   * @param {{ interviewId: string, sessionId: string, reason?: string, answer?: string,
   *   audioFile?: string, questionNumber?: number }} submit - audioFile is an
   *   audio question's recording as a data URL, sent in place of answer
   * @param {string} [token]
   */
  submitPending: (submit, token) => safeSend(IPC.SUBMIT_PENDING, { submit, token }),

  /**
   * The auto-submit succeeded; the app drops its held copy.
   * @param {string} sessionId
   */
  submitSettled: (sessionId) => safeSend(IPC.SUBMIT_SETTLED, { sessionId }),

  /**
   * Dev builds with DEVTOOLS on only: raise a violation as if it had been
   * detected. Refused everywhere else.
   * @param {string} code - a violation code, e.g. "blocked_app"
   * @returns {Promise<{ ok: boolean, error?: string }>}
   */
  devSimulateViolation: (code) => safeInvoke(IPC.DEV_SIMULATE_VIOLATION, code),

  /**
   * Called when Electron confirms the MediaRecorder has actually started.
   * Fires after startProctoring resolves — use this to show a "recording" indicator.
   * @param {() => void} callback
   */
  onProctoringStarted: (callback) => {
    ipcRenderer.removeAllListeners(IPC.PUSH_PROCTORING_STARTED);
    safeOn(IPC.PUSH_PROCTORING_STARTED, () => callback());
  },

  /**
   * Called if screen capture or MediaRecorder fails.
   * @param {(data: { error: string }) => void} callback
   */
  onProctoringError: (callback) => {
    ipcRenderer.removeAllListeners(IPC.PUSH_PROCTORING_ERROR);
    safeOn(IPC.PUSH_PROCTORING_ERROR, (_, data) => callback(data));
  },

  /**
   * Subscribe to the live monitor on the security-check page.
   * @param {(payload: { clean: boolean, unverified: boolean, apps: string[], verdicts: object[] }) => void} callback
   */
  onPreProceedStatus: (callback) => {
    ipcRenderer.removeAllListeners(IPC.PUSH_PRE_PROCEED_STATUS);
    safeOn(IPC.PUSH_PRE_PROCEED_STATUS, (_e, data) => callback(data));
  },

  /** Unsubscribe when leaving the preflight screen. */
  removePreProceedStatusListener: () => {
    ipcRenderer.removeAllListeners(IPC.PUSH_PRE_PROCEED_STATUS);
  },

  // ── Localization
  /** Returns the candidate's active locale code (persisted pref or OS default). */
  getLocale: () => safeInvoke(IPC.GET_LOCALE),

  /** Sets and persists the candidate's chosen locale; broadcasts the change. */
  setLocale: (locale) => safeInvoke(IPC.SET_LOCALE, locale),

  /** Fetches the translation bundle (flat key → string map) for a locale. */
  getTranslations: (locale) => safeInvoke(IPC.GET_TRANSLATIONS, locale),

  /** Returns the list of supported locales: [{ code, name, dir }]. */
  getSupportedLocales: () => safeInvoke(IPC.GET_SUPPORTED_LOCALES),

  /** One-call boot bootstrap: { locale, bundle }. Replaces getLocale + getTranslations at startup. */
  getI18nBootstrap: () => safeInvoke(IPC.GET_I18N_BOOTSTRAP),

  /**
   * Subscribe to locale changes broadcast from other windows/instances.
   * @param {(locale: string) => void} callback
   */
  onLocaleChanged: (callback) => {
    ipcRenderer.removeAllListeners(IPC.LOCALE_CHANGED);
    safeOn(IPC.LOCALE_CHANGED, (_e, locale) => callback(locale));
  },
  removeLocaleChangedListener: () => {
    ipcRenderer.removeAllListeners(IPC.LOCALE_CHANGED);
  },
});

// Capture phase, so the page can't stop these first.

document.addEventListener(
  "contextmenu",
  (e) => {
    e.preventDefault();
  },
  true
);

document.addEventListener(
  "keydown",
  (e) => {
    if (e.ctrlKey || e.metaKey) {
      const key = e.key.toLowerCase();
      if (["c", "v", "u"].includes(key)) {
        // Paste stays allowed in form fields.
        const tag = e.target?.tagName;
        if (key === "v" && (tag === "INPUT" || tag === "TEXTAREA")) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
      }
    }

    if (e.key === "PrintScreen") {
      e.preventDefault();
      e.stopPropagation();
    }
  },
  true
);
