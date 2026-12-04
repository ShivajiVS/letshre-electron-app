# Fail closed

**Decision:** a check that errors, times out or can't answer is never "clean". It is `unverified`, and it blocks.

**Why:** a probe that fails silently is a bypass anyone can trigger: kill the agent, starve the process scan, and every check passes.

**What it means in code:**

- Security check: each probe runs under its own deadline; a missed one marks that check unverified and Continue stays disabled (`src/detector/systemChecks.js` `withDeadline`, `src/detector/preflightVerdict.js`).
- An agent whose source hash doesn't match this build is unverified, not trusted (`preflightVerdict.js`, `src/shared/agentBuild.js`).
- Flow guard: 3 unanswered ticks, or one unanswered door check, blocks the step as unverified (`src/main/flowGuard.js` `nextState`).
- Interview: the display and process checks are ours too. 3 indeterminate ticks in a row open an outage, sent as `check_unverified` (log-only, with `checkOutage`); the check is retried every tick, and down 5 minutes in total or more than 5 times flags the interview for review (`trackIndeterminate` in `systemChecks.js`).
- Interview, the agent: the exception. The agent is ours, so an outage isn't the candidate's fault and never strikes or ends the interview. It is restarted silently and every outage is logged as `agent_unreachable` (log-only). Failing closed here means a reviewer is told: down 5 minutes in total or more than 5 times flags the interview for review, with the cause and what was open when it went down (`src/detector/agentOutage.js`, `trackAgent` in `systemChecks.js`).
- Optional extras fail the other way on purpose: a failing blocklist policy falls back to the built-in lists, and telemetry is dropped. Neither can let a candidate through that the built-ins would stop.

**Cost:** a candidate with a broken agent can't take the interview until it runs. That is what Re-scan and the agent self-heal are for.
