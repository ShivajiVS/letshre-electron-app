"use strict";

// constants.js now reads the interview and API hosts straight from the
// environment with no built-in fallback, so the suite has to supply them the
// same way a real launch does. Only fills what the caller hasn't already set.
process.env.INTERVIEW_FRONTEND_BASE_URL ||= "https://interview.letshyre.com";
process.env.API_BASE_URL ||= "https://api.letshyre.com";

// A developer's own DEVTOOLS setting must not change what the suite sees.
delete process.env.DEVTOOLS;

// Live auto-close defaults to Windows only; the suite tests it everywhere, with
// the process killer stubbed (test/_preflightHarness.js).
process.env.LIVE_AUTO_CLOSE = "1";
