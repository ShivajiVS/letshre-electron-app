"use strict";

// Stand-in for preload.js: same window.electronAPI surface, but every call is
// relayed to the e2e test main, which answers from the running scenario.

const { contextBridge, ipcRenderer } = require("electron");

const INVOKE = [
  "login",
  "logout",
  "getAuthUser",
  "getCandidateProfile",
  "submitRole",
  "fetchProfileImage",
  "submitVoiceSample",
  "submitFaceVerification",
  "storeCandidatePhoto",
  "runPreflight",
  "loadPermissionsPage",
  "loadIdentityVerification",
  "loadRoleSelection",
  "loadInterviewRules",
  "getInterviewRules",
  "proceedToInterview",
  "getSecurityGuardStatus",
  "recheckSecurityGuard",
  "killProcess",
  "killAllProcesses",
  "canElevate",
  "killProcessElevated",
  "killThreatProcess",
  "getSupportInfo",
  "getSupportContact",
  "getUpdateState",
  "getAppVersion",
  "getAuditLog",
  "devSimulateViolation",
  "getAppList",
  "startProctoring",
  "submitProctoringLog",
  "getLocale",
  "setLocale",
  "getTranslations",
  "getSupportedLocales",
  "getI18nBootstrap",
];

const SEND = [
  "startInterview",
  "startPracticeCheck",
  "abortInterview",
  "backToPermissions",
  "loadHowItWorks",
  "retryInterview",
  "loadDashboard",
  "viewDashboard",
  "loadSecurityCheck",
  "loadLanguageSelection",
  "quitApp",
  "recheckSystem",
  "minimizeWindow",
  "openSupport",
  "installUpdate",
  "acknowledgeViolation",
  "interviewComplete",
  "stopProctoring",
  "submitPending",
  "submitSettled",
];

// Subscriptions replace the previous listener, as the real bridge does.
const SUBSCRIBE = {
  onUpdateAvailable: "push-update-available",
  onUpdateDownloaded: "push-update-downloaded",
  onUpdateProgress: "push-update-progress",
  onUpdateError: "push-update-error",
  onUpdateState: "push-update-state",
  onPreflightProgress: "preflight-progress",
  onWarning: "push-warning",
  onViolation: "push-violation",
  onProctoringStarted: "push-proctoring-started",
  onProctoringError: "push-proctoring-error",
  onPreProceedStatus: "push-pre-proceed-status",
  onSecurityGuardStatus: "push-guard-status",
  onLocaleChanged: "locale-changed",
};

const UNSUBSCRIBE = {
  removeSecurityGuardStatusListener: "push-guard-status",
  removeUpdateAvailableListener: "push-update-available",
  removeUpdateDownloadedListener: "push-update-downloaded",
  removePreflightProgressListener: "preflight-progress",
  removeWarningListener: "push-warning",
  removeViolationListener: "push-violation",
  removePreProceedStatusListener: "push-pre-proceed-status",
  removeLocaleChangedListener: "locale-changed",
};

const listeners = new Map();

ipcRenderer.on("e2e:push", (_event, channel, data) => {
  const cb = listeners.get(channel);
  if (cb) {
    cb(data);
  }
});

const api = {};
INVOKE.forEach((name) => {
  api[name] = (...args) => ipcRenderer.invoke("e2e:invoke", name, args);
});
SEND.forEach((name) => {
  api[name] = (...args) => ipcRenderer.send("e2e:send", name, args);
});
Object.entries(SUBSCRIBE).forEach(([name, channel]) => {
  api[name] = (callback) => {
    listeners.set(channel, callback);
    ipcRenderer.send("e2e:send", name, []);
  };
});
Object.entries(UNSUBSCRIBE).forEach(([name, channel]) => {
  api[name] = () => {
    listeners.delete(channel);
    ipcRenderer.send("e2e:send", name, []);
  };
});

contextBridge.exposeInMainWorld("electronAPI", api);
