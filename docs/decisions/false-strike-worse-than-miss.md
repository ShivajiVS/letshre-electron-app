# A false strike is worse than a missed one

**Decision:** when the app isn't sure, it reports less, or reports it as something the site can weigh, rather than something that ends the interview.

**Why:** a false termination costs a real candidate their attempt and there's no appeal in the moment. A missed signal is usually caught again seconds later, by another check, or in the recording.

**What it means in code:**

- Extra displays are strikes on the site's limit, never hard blocks, and are re-sent every 15s so a held one still adds up (`STRIKE_CODES` in `src/shared/violationCodes.js`).
- Overlays count only after 5s visible, and known laptop pop-up utilities are trusted from their install folder (`OVERLAY_TRUSTED_LOCATIONS` in `agent.py`). An overlay is medium: it warns first.
- `focus_lost` and `virtual_desktop` are site-decides: the app pulls the window back, the site's own focus tracking already strikes.
- A security-check card only turns green after two clean reads, and a flow-guard block only clears after two clean ticks, so a flicker doesn't bounce the candidate (`GUARD_CLEAR_TICKS`).
- Redeliveries keep their `id`, so a resend can't count twice.
- Blocked apps, AI tools, renamed apps, remote sessions and virtual machines found during the interview are strikes, not hard blocks. The app closes the apps it can (`src/detector/liveAppCloser.js`), since the locked-down candidate can't. One that stays strikes again only after the rules' held time, so only the strike limit ends the interview.
- A browser running with no window (Edge started by Windows) is closed and logged, never struck (`background: true`, `src/detector/windowProbe.js`).
- What the candidate can't have done is only logged: our own checks failing (`agent_unreachable`, `check_unverified`), the window being minimized or leaving kiosk fullscreen (Windows does that on display changes; the lockdown puts it back), and a launch link arriving mid-interview (ignored, the interview isn't reloaded).
- A window title or connection that looks like an AI service (`ai_signal`) can come from background software: the site warns first and strikes only if it is still there after the held time.
- A focus loss to Windows' own prompts (UAC, Windows Update, Defender, crash reports) is marked `systemPopup` and the site doesn't count it (`SYSTEM_POPUPS` in `osLockdown.js`).
- On the site, a camera that drops out is reopened automatically before `CAMERA_OFF` can strike.

This sits beside [fail-closed](fail-closed.md), not against it: an unanswerable check blocks, but a doubtful finding doesn't end the interview.
