/**
 * Rules read off the candidate profile API.
 *
 * Used in main (ipcHandlers.js) to refuse an interview start. The renderer is
 * sandboxed and can't require() this file, so src/renderer/dashboard.js
 * mirrors isProfileIncomplete by hand — test/candidateProfile.test.js asserts
 * the mirror hasn't drifted.
 */

"use strict";

/**
 * The profile API sends is_profile: false until the candidate has finished
 * their profile on the web app. Only that blocks: a response without the field
 * must not lock every candidate out.
 */
function isProfileIncomplete(data) {
  return data?.is_profile === false;
}

module.exports = { isProfileIncomplete };
