// Does a running app show a window? Windows starts msedge.exe on its own
// (Startup Boost, Widgets, Search, a notification click) with no window at
// all. A browser with no window can't show the candidate anything, so it is
// closed and logged, not struck (docs/decisions/false-strike-worse-than-miss.md).
//
// A process's MainWindowHandle is non-zero only for a visible top-level
// window, so "any process of this image has one" is "it shows a window".

"use strict";

const { execFile } = require("child_process");
const { WINDOW_PROBE_TTL_MS } = require("../shared/constants");

const PROBE_TIMEOUT_MS = 3000;
// Image names come from the blocklist, but nothing that isn't plainly a file
// name goes into a PowerShell command.
const SAFE_NAME = /^[A-Za-z0-9_.\- ]{1,120}$/;

const cache = new Map(); // image name → { at, visible }

function runProbe(processName) {
  return new Promise((resolve) => {
    const script =
      `@(Get-Process -Name '${processName}' -ErrorAction SilentlyContinue | ` +
      "Where-Object { $_.MainWindowHandle -ne 0 }).Count";
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", script],
      { windowsHide: true, timeout: PROBE_TIMEOUT_MS },
      (err, stdout) => {
        const count = Number.parseInt(String(stdout).trim(), 10);
        resolve(err || !Number.isInteger(count) ? null : count > 0);
      }
    );
  });
}

/**
 * @param {string} imageName - e.g. "msedge.exe"
 * @param {{platform?: string, now?: () => number, probe?: (name: string) => Promise<boolean|null>}} [deps]
 * @returns {Promise<boolean|null>} null when it can't tell (not Windows, probe failed)
 */
async function hasVisibleWindow(imageName, deps = {}) {
  const { platform = process.platform, now = Date.now, probe = runProbe } = deps;
  const name = String(imageName || "").toLowerCase();
  if (platform !== "win32" || !SAFE_NAME.test(name)) {
    return null;
  }
  const hit = cache.get(name);
  if (hit && now() - hit.at < WINDOW_PROBE_TTL_MS) {
    return hit.visible;
  }
  const visible = await probe(name.replace(/\.exe$/, ""));
  if (visible !== null) {
    cache.set(name, { at: now(), visible });
  }
  return visible;
}

/** The next probe runs fresh, e.g. after the app just started again. */
function invalidateWindowProbe() {
  cache.clear();
}

module.exports = { hasVisibleWindow, invalidateWindowProbe };
