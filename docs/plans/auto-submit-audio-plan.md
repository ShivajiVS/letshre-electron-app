# Auto-submit: send the recorded audio answer

Date: 2026-12-29. Repos: `letshyre-interview` (site) and `letshre-electron-app` (app).
Status: all four slices built on 2026-12-29, not committed or released.

## Goal

`POST /user/v1/candidate/interview/ai/auto_submit/force/` carries the unsent answer of the current question:

| Question type    | Field        | Value                                                 |
| ---------------- | ------------ | ----------------------------------------------------- |
| `AUDIO`, `VOICE` | `audio_file` | base64 data URL, same format `answer/` receives today |
| everything else  | `answer`     | the saved draft (typed text, code, selected option)   |

Never both. Neither when there is nothing to send. A take that is finished, or still recording, is sent.

## How it worked before

- **Site:** `useAutoSubmitFlow.js` sends `answer` from `readDraft()`. MCQ, code and typing already save drafts, so they need no change. Audio is never sent.
- **Site:** the recording lives in `VoiceQuestion` state (`useAudioRecorder`). Auto-submit swaps in the loader screen, which unmounts the question. An active take is stopped and thrown away.
- **App:** `holdSubmit()` in `backendOutbox.js` copies only `reason` and `answer`, so an `audioFile` from the site would be dropped silently.

## Backend

`auto_submit/force/` accepts `audio_file` (confirmed on 2026-12-29). Nothing blocks the build.

Not confirmed, and not blocking:

1. Which formats: `audio/webm;codecs=opus`, `audio/mp4`, `audio/ogg`, `audio/wav`?
2. Largest request body, on the server and on any proxy? Expect about 5 MB for a 15-minute take at 32 kbps.
3. What comes back for a second auto-submit, for bad audio, and for a too-large body? Can they be told apart?
4. If `answer/` for this question is still being processed, can auto-submit attach the same answer to the **next** question? The request has no question number. This risk exists today for `answer` too. Can we send one?
5. How long can transcription plus scoring take?

**Check on staging:** auto-submit on an audio question, then check the scorecard shows `audio_file_provided: true` and a playable `candidate_audio_file_url`.

## Rules that cover the unforeseen cases

1. Getting the audio never blocks the submit. Any error or a 3 s wait means: submit without it.
2. A rejected audio file never loses the submit. Retry once without it.
3. Audio is sent only for the question it was recorded on (keyed by interview and question number).
4. A later hand-over without audio never removes audio the app already holds.
5. Every outcome is logged (state, size, result; never the audio), so a case we missed shows up.

## Slices

Build in order. Each ends with its tests passing.

### Slice 1 (site): get the audio out of the recorder

`src/hooks/useAudioRecorder.js`

- Add `finish()`, returning `Promise<Blob | null>`:

| Recorder state                        | Result                                                  |
| ------------------------------------- | ------------------------------------------------------- |
| idle, or mic permission still pending | `null`; release the mic so recording cannot start later |
| recording                             | call `recorder.stop()` at once, resolve with the blob   |
| stopped, still decoding               | the same take's blob                                    |
| reviewing                             | the recorded blob                                       |
| take rejected (no sound, unplayable)  | `null`                                                  |
| mic disconnected during the take      | `null` (same as today)                                  |

- Resolve in `onstop` **before** the decode and the `mounted` check, so it works after unmount.
- A take cut off by auto-submit is not decoded or checked for silence; only the existing 1,000-byte minimum applies.
- `recorder.start(1000)`, so data exists before stop. If `onstop` has not fired after 2 s, use the chunks collected.
- Set `audioBitsPerSecond: 32000`. No bitrate is set today. This also shrinks normal answers; check voice matching still works.

New `src/lib/audioDraft.js`, next to `answerDraft.js`:

- `setAudioDraft(key, blob)`, `clearAudioDraft(key)`, `registerRecorder(key, finish)`, `takeAudio(key)`.
- `takeAudio` calls `finish()` synchronously and keeps the result, so a retry reuses it after the question has unmounted.
- `clearDrafts()` also clears audio.

`VoiceQuestion.jsx`: register `finish`, save the blob when a take is accepted, clear it on re-record.

Tests: each row of the table; unmount right after `finish()`; `onstop` never fires; re-record then `finish()`.

### Slice 2 (app): accept and hold the audio

Release this before the site change. An old site is unaffected.

`src/main/backendOutbox.js`

- `holdSubmit` accepts `audioFile`: a string starting `data:audio/…;base64,`, at most 15 MB. Store it as `audio_file` and drop `answer`.
- Bad or too large: log the size and hold the submit without audio. Do not refuse the submit.
- Same session and `questionNumber` handed over again without audio: keep the audio already held. The number stops one question's audio reaching a later one.
- On 400, 413, 415 or 422 for a submit with audio: remove the audio, save, retry once. Other handling is unchanged.
- Timeout with audio: 90 s plus upload time at 64 KB/s.
- Keep audio on the newest 3 held submits only, so the queue file cannot grow without limit.

Also: JSDoc in `preload.js`; `backendHandover` text in `contract/interview-contract.json` and `docs/web-contract.md`, then `pnpm contract:sync`. The field is optional, so the contract `version` stays 8. No IPC channel changes.

Tests (`test/backendOutbox.test.js`): audio held and sent on window close; survives a relaunch; `answer` removed; invalid and oversized audio; second hand-over keeps audio; 413 then success without audio; audio unreadable at rest.

### Slice 3 (site): send it

`src/hooks/interview/useAutoSubmitFlow.js`, in this order:

1. Read the current question type (`session.question`). Put `AUDIO`/`VOICE` in one `isAudioQuestion()` helper.
2. For audio, call `takeAudio(key)` **before any state update**, so the recorder is stopped while still mounted.
3. Call `submitPending` at once without audio. The window can close at any moment, because the lockdown lifts as soon as the session is marked expired.
4. Convert the blob to a data URL (share the code in `useInterviewSession.js`). Set `audio_file`, call `submitPending` again with `audioFile`.
5. Send. On 400, 413, 415 or 422 with audio, send once more without it and log `audio_dropped`.

For non-audio questions nothing changes. For audio questions `answer` is never set.

Log one event per audio auto-submit with `recordViolationEvent` (source `voice`): byte size, and whether it was attached, missing or dropped. `finish()` logs the recorder state as `AUTO_SUBMIT_TAKE`.

Also clear the audio draft when a normal `answer/` succeeds.

Tests: audio question, finished take; while recording; no take; non-audio question; conversion fails; two hand-overs in order; offline then retry sends the same audio; 413 fallback; two triggers at once send one request.

### Slice 4 (site): survive a page reload

Without this, a reload or renderer crash loses the take. If auto-submit had already handed audio to the app, the reloaded page submits without it, succeeds, and calls `submitSettled`, which deletes the app's good copy.

- Save each chunk to IndexedDB under `session_id:question_number` as it arrives. Do not use `sessionStorage` (too small).
- `takeAudio` reads it when memory is empty.
- Delete after a successful answer or auto-submit, on re-record, and when a new interview starts.
- If IndexedDB fails, carry on with memory only.
- Check that a partial `webm` and `mp4` rebuilt from chunks plays and transcribes.

Tests: reload with a finished take; reload mid-recording; storage blocked; old session's audio is never used.

After a reload the recovered take is not shown in the recorder; only auto-submit uses it.

## Checked in a browser

With `pnpm dev:mock` and a generated tone in place of the mic: a reload mid-recording followed by the timer running out, and the timer running out while recording. Both sent about 11 s of decodable `audio_file` and no `answer`, and the saved chunks were cleared afterwards. Not checked: a real mic, the desktop app, and the real backend.

## Edge cases

| Case                                                          | Behaviour                                                             | Slice |
| ------------------------------------------------------------- | --------------------------------------------------------------------- | ----- |
| Timer ends, strike limit, face mismatch, disconnects, hard block | All go through `autoSubmit()`, so all send audio                   | 3     |
| Recording when it fires                                       | Stopped and sent                                                      | 1, 3  |
| Finished take, Next not pressed (or confirm dialog open)      | Sent                                                                  | 1, 3  |
| Never recorded, or mic unavailable or virtual                 | No `audio_file`, no `answer`                                          | 1     |
| Re-recording when it fires                                    | Only the new take; the old one was discarded                          | 1     |
| Silent take cut off by auto-submit                            | Sent; scores like no answer                                           | 1     |
| Muted mic                                                     | Sent as recorded                                                      | 1     |
| Audio left from an earlier question                           | Never sent (different key)                                            | 1     |
| `answer/` still in flight                                     | Audio is sent too, in case `answer/` fails. See backend question 4    | 3     |
| Offline at submit time                                        | Kept, resent when back online                                         | 1, 3  |
| Token expired                                                 | Existing refresh replays the request                                  | none  |
| Window closed during upload                                   | App sends its copy                                                    | 2, 3  |
| Window closed in the milliseconds before conversion ends      | App submits without audio. Accepted gap                               | 3     |
| App quit or computer off after hand-over                      | Sent at next launch, for up to 7 days                                 | 2     |
| Site and app both send                                        | Second is refused and dropped. See backend question 3                 | 2     |
| Server rejects the audio or size                              | Submitted without audio, logged                                       | 2, 3  |
| Server error or timeout                                       | App retries with audio; site retries on "Try again" or reconnect      | 2, 3  |
| Slow network                                                  | Longer app timeout; site has none                                     | 2     |
| Another account signs in before the app resends               | Should be refused and dropped. Not confirmed                          | 2     |
| Page reload or renderer crash                                 | Recovered from IndexedDB                                              | 4     |
| Crash of the whole app mid-recording, no reload               | Audio lost. The screen recording (with mic) is the only fallback      | gap   |
| Older app with new site                                       | Site sends audio; only the app's backup copy lacks it                 | gap   |
| Normal browser, no app                                        | Site sends audio; no backup                                           | 3     |

## Privacy

Held audio is encrypted on disk with the existing outbox key, deleted once delivered, and dropped after 7 days. Audio and tokens are never logged. The IndexedDB copy is not encrypted and is deleted as described in slice 4.

## Release order

1. App release with slice 2.
2. Site deploy with slices 1, 3 and 4.
3. Staging check: the scorecard check above, then each trigger once while recording.

## Decisions for you

| Decision                                      | Plan assumes                                  |
| --------------------------------------------- | --------------------------------------------- |
| Rejected audio: submit without it, or block?  | Submit without it                             |
| Send a silent take?                           | Yes                                           |
| Slice 4 now, or later?                        | Now; without it a reload loses the audio      |
