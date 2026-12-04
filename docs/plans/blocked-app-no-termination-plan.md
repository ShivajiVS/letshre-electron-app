# Plan: a blocked app no longer ends the interview

Status: built on `main` in both repos (2026-12-04), not yet released. Touches two repos: this app (`letshre-electron-app`) and the site (`letshyre-interview`).

**Decided (section 6):** D1 changed: AI tools, renamed apps, remote sessions and virtual machines are strikes too, and the app closes the AI tools and renamed apps it can. D2: one strike per blocklist category. D3: built now, not phase 2: a browser with no window is closed and logged (`background: true`), never struck. D4: no free warning during the interview; before it starts, a warning only.

**Built differently from the text below:**

- No old-desktop gate (2.2a): the site treats these codes as strikes whatever `isHardBlock` says. An old desktop build can't close the app, so a blocked app there strikes again every `heldSeconds` until the limit, instead of ending the interview at once. Raise `VITE_MIN_DESKTOP_VERSION` to the new build to get auto-close everywhere.
- The "we closed it" copy is one fix line, `inInterview.fix.electron.appClosed`, used when the payload has `autoClose`. The held banner keeps its existing copy.
- The background-browser check runs in main (`src/detector/windowProbe.js`, PowerShell `MainWindowHandle`), not in the agent.

## Goal

Once the interview has started, a blocked app (meeting, screen-share, casting/remote or browser) must not end it on sight. Instead:

1. The desktop app closes the app itself, straight away.
2. The site shows a warning that names the app, and the incident counts as **one strike**.
3. If the app keeps coming back, it strikes again only after the rules' held time (`heldSeconds`), the way a connected display does today.
4. Only the site's normal strike limit (`rules.strikes`, `MAX_VIOLATIONS`) can end the interview.

**Scope (D1, decided):** `ai_tool`, `renamed_app`, `remote_session` and `virtual_machine` are strikes too. `overlay`, `virtual_camera`, `agent_unreachable`, `check_unverified` and the window codes are unchanged.

## 1. Why it ends today

| Step | Where | What happens |
| --- | --- | --- |
| Detect | `src/detector/systemChecks.js` `runDetectionTick` (every 5s, plus right away on an agent `process_started` push) | `tasklist` finds e.g. `msedge.exe`. One violation per category, always `"high"` |
| Escalate | `systemChecks.sendViolation` | `isHardBlock = !isStrikeCode(code) && (severity === "high" \|\| count >= 2)`, so `blocked_app` is **always** hard |
| Route | site `src/hooks/electron/useElectronViolation.js` → `isElectronHardBlock` | Hard unless the code is a `strike` or `logOnly` in `src/lib/electronViolations.js`. `blockedApp` is neither |
| End | site `useViolationMonitor.handleElectronHardBlock` → `Interview.jsx` `onHardBlock: () => autoSubmit(ELECTRON_SECURITY)` | Auto-submits and shows `TerminationNotice` (the screen in the report) |
| Before start | `handleElectronHardBlock` while `!isActive` sets `pendingHardBlockRef`. The flush effect calls `onHardBlock` **the moment the session becomes active** | This is the "ended right as the interview started" case: an app picked up between the hand-off and the session start ends the interview on its first frame |

The candidate can't even close the app themselves: the window is locked down, the taskbars are hidden (`feat/taskbar-lockdown`), and elevation and kill IPC are refused or local-only mid-interview (`ipcHandlers.js`: `KILL_BLOCKED_APP` is `SCOPE.LOCAL`; `KILL_BLOCKED_APP_ELEVATED` refuses while `isSessionActive`). Making the code a strike without auto-close would only delay the termination: the app would stay running, keep re-striking, and hit the limit. **Auto-close is the core of the fix, not an extra.**

## 2. Design

### 2.1 Desktop app

**a. `blocked_app` becomes a strike code.**
`src/shared/violationCodes.js`: add `CODE.BLOCKED_APP` to `STRIKE_CODES`, so `isHardBlock` is always `false` for it. Update the comment above `STRIKE_CODES`.

**b. Close it in main during the session: new `src/detector/liveAppCloser.js`.**

- Called from `runDetectionTick` for each failing process category **except `ai`**, after `sendViolation`. That order means the evidence (`recordingOffsetMs`, audit entry) is captured at detection time, not after a ~3s kill.
- Uses the existing `processKiller.killSingleProcess(name)` (services, then companions, then PID by PID, with a relaunch watch). Never `killSingleProcessElevated`: a UAC prompt would cover the proctored screen and break the lockdown.
- **Single-flight per app:** a second tick, or a `process_started` burst, while a close is running joins it instead of starting another kill.
- **Per-incident budget:** at most 3 close attempts per app per incident (`LIVE_CLOSE_MAX_ATTEMPTS`). After that it stops trying, so a service-restarted app can't make us loop `taskkill` every 5s. The budget resets after the app has been gone for 20s.
- Calls `invalidateProcessCache()` after each attempt, so the next tick doesn't see the app in the 3s cache.
- Writes `appendAuditEvent("live_close", { app, outcome, attempt })`, the local evidence of what was closed.
- Starts in `start(win)` and resets in the session teardown (wherever `_clearSessionContext` / `clearUnacked` run), so no budget or in-flight state leaks into the next interview.
- Kill switch: a `LIVE_AUTO_CLOSE` constant (default on), read in `constants.js`, so support can turn it off without a code change if a kill misbehaves on some machine.

**c. Tell the site the app is being closed: additive payload field.**
`sendViolation` meta and payload gain `autoClose: true` for `blocked_app` sent while live close is on. The site uses it to (1) pick "we closed it" copy and (2) know that this desktop build closes apps, which section 2.2a relies on. It is optional, so older sites ignore it.

**d. Re-sends already give the site the held signal.** While the app stays (relaunch, `access-denied`), the next tick re-sends it after the 15s cooldown (`VIOLATION_COOLDOWN_MS`), exactly like `external_display`. When it is gone, re-sends stop. No new IPC channel is needed.

**e. Contract.** `contract/interview-contract.json`: `blocked_app` → `"treatAs": "strike"`, `"neverHardBlock": true`, meaning extended with "closed by the app; re-sent every 15s while it stays". Add `autoClose` to the payload description. Bump `version` to 6 (the meaning changed). `docs/web-contract.md` code table, the `HARD_CODES` sample, and the "never softer" rule (see 2.2a). `docs/detection.md` "During the interview" and "Closing blocked apps" (the "never during an interview" line now applies only to elevation). `docs/decisions/false-strike-worse-than-miss.md`: add a bullet. `docs/release-checklist.md` row "Blocked app mid-interview" (expected result changes, see section 5).

### 2.2 Site

**a. Map `blockedApp` as a strike, gated on the desktop build.**
`src/lib/electronViolations.js`:

- `resolveElectronViolation` returns `strike: true` for `blocked_app` **when `payload.autoClose === true` or `payload.isHardBlock === false`** (a v6 desktop app).
- An older desktop build (no `autoClose`, `isHardBlock: true`) keeps today's hard behaviour. That build can't close the app, and the candidate can't either, so softening it would only turn an instant end into a slow one with extra strikes. This also keeps the contract rule "the site may treat a code as harder, never softer" true for old builds.
- Later, once the auto-close build is the minimum, raise `VITE_MIN_DESKTOP_VERSION` and drop the gate.

**b. Incident handling in `useViolationMonitor.handleElectronViolation`.**
A `blockedApp` strike goes through the same incident branch as the display:

```js
strikeKey: `ELECTRON_BLOCKED_APP:${category}`,   // one act per category
incident: true, ongoing: true,
incidentStartedAt, restrikeAfterMs: HELD_RESTRIKE_SECONDS * 1000,
remindWhileHeld: true, heldTtlMs: BLOCKED_APP_GONE_MS, // 25s: > 15s cooldown + 5s tick + kill time
```

Track `lastSeenAt` per category in a ref (like `displayRef`), so a re-send inside `BLOCKED_APP_GONE_MS` is the same incident, and a later relaunch is a new one.

**c. Before the session is active: warn only, no strike.**
A `blocked_app` buffered while `!isActive` is flushed as a warning (`countsAsViolation: false`) with `outcome: "pre_start_closed"` in the proctoring log. It no longer sets `pendingHardBlockRef`. Reasoning: the door check passed seconds earlier, and the app has already been closed by the time the candidate sees question 1. If it is still being re-sent after the session goes active, the normal strike path in 2.2b takes over. Other hard codes keep `pendingHardBlockRef` as now.

**d. Copy, in all 19 locales of `src/i18n/locales/*/interview.json`.**

- `violations.electron.blockedApp.closed`: "{apps} was opened during your interview, so we closed it. This counts as a warning."
- `violations.electron.blockedApp.held`: "{apps} couldn't be closed and is still running. It will count again in {seconds}s." (`remindWhileHeld`)
- `inInterview.fix.electron.blockedApp`: keep "Close the app and keep it closed until the interview ends."

The strike counter ("2 of 3") comes from the existing strike UI. `violationCopy.test.js` and the locale parity tests cover the new keys.

**e. Termination wording.** When blocked-app strikes reach the limit, the end goes through the strike-limit path, so `TerminationNotice` shows the limit reason, not "Blocked App Detected". Check that `securityBlock` is **not** set on the strike path (today it is set only in `handleElectronHardBlock`).

## 3. Edge cases

| # | Case | Expected behaviour | Handled by |
| --- | --- | --- | --- |
| E1 | App opened mid-interview, closes cleanly | Closed within ~1s of launch (agent push), one warning and one strike | 2.1b, 2.2b |
| E2 | App relaunches itself (Zoom launcher, Teams auto-start, Slack updater) | Companions are killed first. If it still respawns, it is the same incident while re-sent within 25s. Re-strike only after `heldSeconds`; at most 3 close attempts | 2.1b budget, 2.2b |
| E3 | Service-backed app (AnyDesk, TeamViewer, Parsec as a service), non-admin | `access-denied`, no UAC. The held reminder shows; re-strike every `heldSeconds` until the limit ends it. This is intended: a remote-control service starting mid-interview is a real risk | 2.1b (no elevation), 2.2b |
| E4 | Windows itself starts `msedge.exe` (Startup Boost, Widgets, Search, Copilot, a notification click) | Closed and one strike: **a false strike risk**. See D3 | D3 |
| E5 | Chrome "continue running background apps" relaunched by an updater | Same as E2 | 2.1b |
| E6 | Two categories at once (Zoom + Chrome) | Two violations, two incidents, two strikes. With `strikes: 3` that is close to the limit. See D2 | D2 |
| E7 | A second app in the same category during an open incident (Chrome, then Edge 3s later) | Event text changes, so the app sends a new violation immediately, but the site's `strikeKey` is per category: same incident, no extra strike before `heldSeconds` | 2.2b |
| E8 | App present at hand-off (launched after the last door check), before `startProctoring` | Closed by main, warning without a strike when the session starts | 2.2c |
| E9 | Page reload or crash mid-interview | Unacked violations are redelivered with the same `id`; `firstDelivery` dedupes, and strikes are persisted per session in sessionStorage, so nothing counts twice | existing |
| E10 | Violation not acked (page busy) | Strike codes never start the 8s hard-block resend (`holdUntilAcked` only does that for `isHardBlock`). Normal redelivery on the next page load | existing |
| E11 | Kill hangs or `tasklist` fails | Kill has its own timeouts. A failing process check is `indeterminate`, and 3 in a row is still `check_unverified` (hard). Fail-closed is unchanged | existing |
| E12 | Old desktop build + new site | Hard, as today (gate in 2.2a) | 2.2a |
| E13 | New desktop build + old site | Old site sees `isHardBlock: false` and routes to `onSoftBlock` → `raiseViolation` as a plain strike (no incident key) → **every 15s re-send is a new strike**. Ship the site first (section 4) | rollout order |
| E14 | Interview ends while a close is in flight | `sendViolation` is already suppressed after the session ends; the closer checks `isSessionActive` before each attempt and is reset on teardown | 2.1b |
| E15 | Practice check / pages before the interview | Unchanged: the flow guard modal and Close buttons. Live close only runs while `isSessionActive` | 2.1b |
| E16 | Company policy allows an app (`allow`) | Not in the blocklist in force, so never detected or closed (`blocklist.js` drives both) | existing |
| E17 | Candidate's unsaved work in the closed app (browser tabs, a Teams call) | Force-closed. The rules step must say so (see section 4, step 1) | copy |
| E18 | AI tool on the blocklist (`category: "ai"`) | Not auto-closed, stays `ai_tool`, hard. Unchanged | scope |
| E19 | macOS | `killSingleProcess` uses `ps` + `kill`, which is unit-tested only. Run E1 to E3 on a real Mac before enabling it there, or ship `LIVE_AUTO_CLOSE` off on darwin | 2.1b |
| E20 | The kill races the agent's `renamed_blocked_app` check (same binary under another name) | Not closed by live close (it isn't on the image-name list); stays `renamed_app`, hard. Unchanged | scope |

## 4. Rollout order

1. **Site first** (`letshyre-interview`): 2.2a to 2.2e. It is a no-op until a desktop build sends `autoClose`, because of the gate. Also update the rules copy, wherever the site's rules list blocked apps: "Blocked apps opened during the interview are closed automatically and count as a warning."
2. `pnpm contract:sync` after the app's contract change, then the site's contract test.
3. **Desktop app**: 2.1a to 2.1e, released with `LIVE_AUTO_CLOSE` on for Windows.
4. Watch the proctoring logs for `ELECTRON_BLOCKEDAPP` outcomes and `live_close` audit outcomes for a week. In particular, how often `msedge.exe` shows up with no user action (E4).
5. Raise `VITE_MIN_DESKTOP_VERSION` to the auto-close build and remove the gate in 2.2a.

## 5. Tests

**App** (`test/`):

- `violationCodes.test.js`: `blocked_app` is a strike code; `ai_tool` is not.
- `detectionSession.test.js`: a tick with `zoom.exe` sends `blocked_app` with `isHardBlock: false` and `autoClose: true`, then calls the closer once. A second tick during the close doesn't start a second kill. After 3 attempts it stops. The `ai` category is never closed. Nothing is closed after the session stops.
- New `liveAppCloser.test.js`: single-flight, budget reset after the app has been gone 20s, no elevated call ever, audit entry per attempt.
- `hardBlockRedelivery.test.js`: `blocked_app` doesn't start the 8s hard resend.
- `contract.test.js`: passes with contract v6.
- `docs/release-checklist.md` "Blocked app mid-interview": *Launch Chrome, then Zoom, during the interview → each closes within ~2s, a warning with one strike each, the interview continues; AnyDesk service on STD → held reminder, re-strike after `heldSeconds`.*

**Site:**

- `electronViolations.test.js`: `blocked_app` with `autoClose` is a strike; without it and with `isHardBlock: true` it is hard (old build).
- `useViolationMonitor.test.js`: re-sends within 25s are one incident; a relaunch after 25s is a new strike; pre-start `blocked_app` flushes as a warning with no strike and doesn't terminate; reaching `MAX_VIOLATIONS` through blocked-app strikes ends the interview via the limit path.
- `TerminationNotice.test.jsx`: the limit reason is shown, not "Blocked App Detected".

## 6. Decisions to make before building

| # | Question | Recommendation |
| --- | --- | --- |
| D1 | Should AI tools, renamed apps, remote sessions and VMs also stop ending the interview? | **No.** They are the cheating signals the product exists to stop, and a closed AI tool may already have read the screen. Keep them hard |
| D2 | One strike per category, or one strike per detection tick across all categories? | Per category (simplest, matches the payload). If E6 feels harsh with `strikes: 3`, use one shared `strikeKey` `ELECTRON_BLOCKED_APP` for all categories: one act, one strike |
| D3 | Edge launched by Windows (E4) | Phase 2: have the agent report whether a blocked browser process owns a visible top-level window. A windowless one is closed and logged (`logOnly`), not struck. Measure first (rollout step 4), per [shadow mode before enforcement](../decisions/shadow-mode-before-enforcement.md) |
| D4 | Should the first blocked-app incident be a free warning (no strike)? | No for the interview, yes before it starts (2.2c). A free first warning invites "open, look, get closed" |
