# Detection

What the app checks, when, and how a finding becomes a violation.

- [Detection layers](#detection-layers)
- [The security check](#the-security-check)
- [Between the security check and the interview](#between-the-security-check-and-the-interview)
- [During the interview](#during-the-interview)
- [Violation model](#violation-model)
- [Reliability rules](#reliability-rules)
- [Things the candidate didn't do](#things-the-candidate-didnt-do)
- [Agent outages](#agent-outages)
- [Closing blocked apps](#closing-blocked-apps)
- [Optional security-check endpoints](#optional-security-check-endpoints)

## Detection layers

**Node tier**

| Check                        | How                                                           | File                             |
| ---------------------------- | ------------------------------------------------------------- | -------------------------------- |
| External / extended displays | `screen.getAllDisplays()` (native, instant)                   | `src/detector/hdmiDetector.js`   |
| Blocked apps running         | `tasklist /FO CSV` (Win) / `ps` (mac), exact image-name match | `src/detector/mirrorDetector.js` |
| Blocked app just launched    | Agent `process_started` push → immediate detection tick       | `src/detector/systemChecks.js`   |

**Python agent (`agent.py`)**: behavioural checks, a process‑start watcher and a physical‑monitor count, run in parallel under a 9.5s budget:

1. Window‑title scan (Win32 / AppleScript / wmctrl)
2. Suspicious network connections (AI/cheating API domains, via `psutil` + reverse DNS, cached)
3. Loaded‑DLL / module signatures (`tasklist /M`, catches renamed binaries)
4. Browser‑automation drivers (ChromeDriver, Selenium, …)
5. Suspicious Win32 window classes
6. AI interview‑copilot tools (process name / install path / stealth cmdline flags)
7. Transparent click‑through overlays (`WS_EX_LAYERED|TRANSPARENT|TOPMOST`). Only windows visible for 5s count, so volume/brightness pop‑ups are ignored; laptop pop‑up utilities in `OVERLAY_TRUSTED_LOCATIONS` are trusted only from their install folder. Reported as medium: the first one warns, the next ends the interview.
8. Virtual audio devices (VB‑Cable, Voicemeeter, …)
9. Remote sessions, virtual machines, and blocked apps running under another name (`RENAMED_APP_BLOCKLIST`, which must equal the Windows names in `appList.js`; `test/agentBlocklistParity.test.js` checks it)
10. Virtual cameras (OBS Virtual Camera, ManyCam, Snap Camera, XSplit VCam, e2eSoft VCam, Logi Capture, AlterCam, CamTwist, mmhmm, …): DirectShow video inputs in the registry plus `Win32_PnPEntity` Camera/Image devices on Windows, `system_profiler SPCameraDataType` on macOS. Only a live one is a threat: for OBS on Windows, its `OBSVirtualCamVideo` shared memory exists; for the others (and OBS on macOS), the app that feeds it is running (`VIRTUAL_CAMERA_FEEDERS`), whose PID lets the check page offer Close. One that is only installed, like the camera OBS registers on install, comes back in `notices` and shows as a note on a passing card. The site never picks a virtual camera anyway. NVIDIA Broadcast is allowed: it filters the real webcam. The keyword lists must equal `virtualCameras` in the contract (`test/test_agent_cameras.py`). Medium, like virtual audio: the first one warns, the next ends the interview.
11. **Process‑start watcher**: diffs `psutil.pids()` every 500ms and pushes `{"type":"process_started","name","pid"}` over the pipe. During an interview a blocklisted name runs a detection tick straight away instead of waiting up to 5s; the 5s tick stays as the safety net.
12. **Physical monitor count** (`EnumDisplayDevices`): catches Windows _"Duplicate"_ mode, which the logical‑display API reports as a single screen.

The built-in blocked‑app lists (meeting, screen‑share, casting, browsers, AI tools) and their friendly names live in `src/shared/appList.js`. Everything that reads them goes through `src/shared/blocklist.js`, which applies the optional [company policy](#optional-security-check-endpoints), so detection, the check cards, the kill whitelist and the page's app names always agree.

## The security check

`preflight.html` + `src/renderer/preflight.js` (page logic in `preflightModel.js`), driven by `systemChecks.runChecksOnce()`:

- The display, process and agent probes run concurrently, each under its own deadline (`PREFLIGHT_*_DEADLINE_MS`). A missed deadline marks only that check unverified, never clean.
- Scans carry a token, so a scan the page abandoned can't overwrite a newer result.
- `preflightVerdict.js` maps raw detector output to the verdict the page shows.
- A live monitor re-reads processes and displays every 2s (`PRE_PROCEED_INTERVAL_MS`). A card only turns green again after two clean reads in a row.
- **Continue** is re-verified in main. A pass older than 60s (`PREFLIGHT_RESULT_MAX_AGE_MS`) gets a quick re-check (3s budget) instead of a full rescan.
- A hung agent is restarted; crash respawns back off.

## Between the security check and the interview

`src/main/flowGuard.js` keeps checking the machine on permissions, identity verification, role selection and the rules step. Main is the authority; the page's modal (`src/renderer/securityGuard.js`) only shows the state.

- Every 2s (`GUARD_INTERVAL_MS`) it checks processes, displays and the agent.
- States: `clear`, `blocked` (something found), `unverified` (a check didn't answer 3 ticks in a row, `GUARD_UNVERIFIED_TICKS`). A block clears after 2 clean ticks (`GUARD_CLEAR_TICKS`).
- Every forward step runs a fresh "door" check first (2.5s budget, `GUARD_DOOR_CHECK_DEADLINE_MS`). An unanswered door check counts as unverified straight away.
- The modal offers Close per app, Close all, Check again and Leave setup. The taskbar flashes when a block starts while the window isn't focused.
- A stopped agent is waited for, then restarted, each attempt further apart (5s up to 30s).

## During the interview

Live detection starts as soon as Start Interview hands off to the interview page: the first tick runs immediately, then every 5s (`DETECTION_INTERVAL_MS`), so nothing goes unchecked between the flow guard and the interview. Each `runDetectionTick` covers:

- external display and duplicate-mirror,
- blocked processes launched mid-interview,
- agent deep-scan threats (every threat code in a scan is sent, not only the first; threats sharing a code are one violation, with all their apps),
- and agent reachability: see [Agent outages](#agent-outages).

Window and OS events (minimize, fullscreen exit, close attempt, focus loss, virtual desktop) come from the [lockdown](lockdown.md) and go through the same `sendViolation`.

**Blocked apps found during the interview are closed by the app** (`src/detector/liveAppCloser.js`), because the candidate can't: the window is locked down and the taskbars are hidden. After the violation is sent, each blocked app (every category, AI tools included) goes through `killSingleProcess`, and an AI tool or renamed app the agent reported with a PID goes through `killThreatProcess`.

- Never elevated: a UAC prompt would cover the interview.
- One close at a time per app; a tick that finds it again joins the close in flight.
- At most 3 attempts per incident (`LIVE_CLOSE_MAX_ATTEMPTS`). An app not seen for 20s (`LIVE_CLOSE_RESET_MS`) starts a new incident.
- Each attempt is in the audit log as `live_close` with its outcome.
- On by default on Windows only; `LIVE_AUTO_CLOSE=0|1` in `.env` overrides it.

A browser with no window (`MainWindowHandle` 0 for every process of that image, `src/detector/windowProbe.js`) was started by Windows (Edge Startup Boost, Widgets, Search). It is closed too, but sent with `background: true` so the site logs it without a strike. A probe that fails counts as a window.

## Violation model

`systemChecks.sendViolation(win, event, severity, { code, category, apps })` is the single choke point for every violation. It:

- **Tags** it with a UUID `id` and a machine‑readable `code` from `src/shared/violationCodes.js` (`suspicious_activity` when the caller gives none);
- **De‑duplicates** with a per‑event cooldown (`VIOLATION_COOLDOWN_MS`, 15s);
- **Escalates** repeat offences (`isHardBlock = severity === "high" || count >= 2`), except the codes in `STRIKE_CODES` (blocked apps, AI tools, renamed apps, remote sessions, virtual machines, extra displays, focus loss, virtual desktop), which are never hard blocks: the site decides;
- **Pushes** to the web app: `webContents.send("push-violation", payload)`;
- **Holds** every violation until the web app acknowledges its `id`, re‑sending it if not (see [web-contract.md](web-contract.md#acknowledgement-and-redelivery)).

The web app records each violation in its proctoring log; that log is how violations reach the backend (see [web-contract.md](web-contract.md#proctoring-log-and-auto-submit-hand-over)).

For agent threats, `event` is built from the code and the app names ("AI tool detected: parakeetai-desktop"). The agent's own detail can hold file paths, window titles and IP addresses, so it only goes to the local audit log.

Payload delivered to the renderer, and the full code table: [web-contract.md](web-contract.md#violation-payload).

## Reliability rules

- **Fail‑closed, never fail‑open.** A check that errors or times out returns `indeterminate`, not "clean". During a live interview, several consecutive `indeterminate` results of the display or process check (`INDETERMINATE_ESCALATION_THRESHOLD`, 3) escalate to `check_unverified`. The agent is handled as an outage instead (below). See [decisions/fail-closed.md](decisions/fail-closed.md).
- **One verdict path.** All live checks run in a single `runDetectionTick` and route through one `sendViolation`, so there is no duplicate timer, race, or double‑fire.
- **Pipe‑first agent.** Electron talks to the agent over a stdin/stdout JSON pipe (no TCP port, so no AV/firewall/port conflicts). HTTP `:9999` remains only as a best‑effort fallback, and a failed bind is non‑fatal.
- **Agent outages are ours, not the candidate's.** See [Agent outages](#agent-outages).
- **No local violation page.** Enforcement is the web app's job. See [decisions/site-owns-enforcement.md](decisions/site-owns-enforcement.md).

## Things the candidate didn't do

These never strike or end the interview; the site logs them:

- `window_minimize` and `fullscreen_exit`: the window can't be minimized or leave kiosk fullscreen by the candidate's hand. Windows does it on display changes, and `lockdownGuard.js` puts it back.
- `launch_link`: a `letshyre://` link during the interview is ignored (`protocolHandler.js`). The interview isn't reloaded or swapped to the new link.
- `focus_lost` with `systemPopup: true`: Windows' own prompt took focus (`SYSTEM_POPUPS` in `osLockdown.js`: UAC, sign-in, Windows Update, Defender, SmartScreen, crash reports). The site doesn't strike that focus loss.

`ai_signal` (the agent's `suspicious_window_title` and `suspicious_network`) can come from background software, so the site warns the first time and strikes only if it is still there after `heldSeconds`.

## Agent outages

The agent is part of this app, so it not answering is never the candidate's fault. It never strikes and never ends the interview (`trackAgent` in `systemChecks.js`, `src/detector/agentOutage.js`).

- One missed answer is ignored (a busy agent). Two in a row (`AGENT_RESTART_AFTER_FAILURES`) is an outage: the agent is restarted straight away, and again on later ticks until it answers. `agentManager` leaves an agent that is still booting alone.
- The OS lockdown re-arms itself: the new agent answers `lockdown_poll` with `active: false`, so the next poll sends `lockdown_start` again (`osLockdown.js`).
- Each outage is sent as `agent_unreachable` (log-only) when it starts and when it ends, with `agentOutage`: its number, start, duration, the interview's total down time, and at the start the cause (`exited` with the exit code, `not_responding`, `not_running`, `blocked`) and evidence (`focus_lost` within 30s before, `running:taskmgr.exe` and other process tools). It is in the audit log as `agent_outage`.
- Down 5 minutes in total (`AGENT_OUTAGE_REVIEW_MS`) or more than 5 times (`AGENT_OUTAGE_REVIEW_COUNT`) flags the interview for review (`review: true`, sent once as `phase: "review"` if it happens mid-outage). The candidate sees nothing.
- A degraded agent (one of its own checks errored) or an unknown monitor count is only audited (`agent_degraded`).
- The display and process checks are handled the same way: 3 unanswered ticks open an outage sent as `check_unverified` with `checkOutage` (`check`: `hdmi` or `process`), retried every tick, logged, and flagged for review on the same thresholds.

While the agent is down, its checks (AI tools, overlays, renamed apps, remote sessions, virtual machines, virtual cameras, Duplicate mode) are off. Blocked apps by name and extra displays keep working: they run in this app.

## Closing blocked apps

The security check and the flow guard list every blocked app they find, each with a **Close** button (`processKiller.js`). Only apps on the blocklist in force can be closed.

1. **Services first.** A vendor service that would restart the app is stopped (`APP_SERVICES`: AnyDesk, TeamViewer, Parsec, Splashtop, Chrome Remote Desktop).
2. **Relaunchers next.** Launchers/updaters that bring the app back are killed before it (`APP_COMPANIONS`, e.g. `zoomlauncher.exe`). Squirrel's shared `Update.exe` (Discord, Slack, classic Teams) is only touched inside that vendor's own install folder (`APP_COMPANION_SCOPES`); if the path can't be read it is left alone.
3. **PID by PID**, children before parents, never with `taskkill /T`. Our own process, its parents and children, and the agent are excluded.
4. **Honest outcome.** The app re‑scans (same folder scoping) and watches ~3s for a relaunch, then reports one of `closed`, `already-gone`, `respawned`, `access-denied`, `still-running`, `spawn-error`, … The page shows a matching message for each.

If an app needs administrator rights (`access-denied`, or `respawned` because of a service), the button becomes **Close with admin rights**: one UAC prompt covers all its processes and services. It is offered only to admin accounts (group SID `S-1-5-32-544`, so it works on non‑English Windows), once per app, and never during an interview (where the app closes blocked apps itself, without elevation; see [During the interview](#during-the-interview)). Standard users get manual instructions instead.

Agent threats with a PID (deep scan card) get Close all too.

> macOS uses `ps` + per‑PID `kill` and an admin‑password dialog for the elevated retry. It is covered by unit tests only; it has not been run on a real Mac yet.

## Optional security-check endpoints

Both are off unless their path is set in `.env` (relative to `API_BASE_URL`, must start with `/`). Both send `Authorization: Bearer <accessToken>` with a 5s timeout and never hold up the candidate.

**Blocklist policy** (`src/main/blocklistPolicy.js`): `GET <PREFLIGHT_POLICY_PATH>`, once on Start Interview; cleared on logout and on returning to the dashboard.

```json
{
  "allow": ["slack.exe", "slack.app"],
  "block": [{ "name": "examtool.exe", "category": "screen", "displayName": "Exam Tool" }]
}
```

- `allow` removes built-in entries; AI tools can't be allowed. `block` adds image names to a card: `meeting`, `screen`, `wireless`, `browser` or `ai`. `displayName` is optional.
- Names are lowercased and must match `^[\w.\- ]{1,120}$`; at most 200 entries per list. Invalid entries and OS/app process names are dropped.
- The result drives detection, the check cards, the kill whitelist and the page's app names. Unset, failing or invalid → the built-in lists.

**Scan telemetry** (`src/main/preflightTelemetry.js`): `POST <PREFLIGHT_TELEMETRY_PATH>` after each security-check scan the page keeps. No process names, paths or personal data:

```json
{
  "scanId": "m1x2y3-ab12cd",
  "capturedAt": "2026-09-24T10:00:00.000Z",
  "appVersion": "1.4.4",
  "agentVersion": "2.1.0",
  "agentSource": "0123456789ab",
  "platform": "win32",
  "arch": "x64",
  "osRelease": "10.0.26200",
  "locale": "en",
  "canProceed": false,
  "durationMs": 1830,
  "verdicts": [
    {
      "id": "browser",
      "status": "fail",
      "reasonKey": "preflightResults.browserRunning",
      "blockedCount": 1
    },
    {
      "id": "agent",
      "status": "fail",
      "reasonKey": "preflightResults.agentThreatsDetected",
      "threatTypes": ["remote_session"]
    }
  ],
  "timings": { "display": { "durationMs": 4, "outcome": "ok" } },
  "policyApplied": false
}
```

Any 2xx is success. Failures are retried up to 3 times with backoff, then dropped; at most 20 are queued in memory.
