---
name: ga-playtest-research
description: Observe where a first-time player gets stuck. Run an uncoached five-minute think-aloud, collect optional local telemetry, and hand the evidence to the newcomer check. Not for replacing consent or observing a player remotely.
---

# First-play research

Use this kit at the greybox, playable slice or release with a fresh player and the normal opening, controls, speed and guidance. Give the player the candidate in their chosen language, on their device. Use a fresh profile and the exact build under review. If the owner has already seen how this opening works, record that exposure and invite a fresh player for the newcomer judgment.

1. Choose three to six observable steps, such as opening, first move, consequence, result and retry. Set each marker when the step becomes visible. Record build, locale and device. Keep QA controls outside the game interaction root.
2. Read the [five-minute script](think-aloud.md). A player can decline telemetry and still play. Collect timestamped notes by hand and take game-only screenshots if they agree.
3. Open the session JSON and any named screenshots in the local [viewer](viewer/index.html). Read the timeline, look at the clicks or pointer dwell over the relevant frame and check which steps the player reached. Compare each possible stuck moment with what they saw and said.
4. Submit the [check 2 handoff](think-aloud.md#handoff-for-check-2) to the playtest researcher, producer and UX. Record the player's own goal, first action and expected response, then their explanation for the ending or stopping. Attach the moment and one proposed change for each observed blocker. Retest the changed moment with a different newcomer on the new build.

The telemetry summary always asks for human review. A scripted run verifies instrumentation. Silence, a slow action, or a cluster of clicks can also mean deliberation, a normal repeated control, or an accessibility issue. Read the footage or notes before assigning a cause. Leave unobserved evidence pending.

## Include the recorder

Copy `harness/cli/lib/telemetry.mjs` into the game or its local QA build and import it from the normal browser input layer. Use authored IDs for a build label, locale, steps, action families and screenshot markers. Keep telemetry out of rules, observations and agent policies. In real-time games record meaningful attempts from intentional input handlers, including keyboard, touch and controllers. Keep timer ticks and continuous movement samples out of `action()`.

```js
import { createRecorder, downloadSession } from './ga-telemetry.mjs';

const recorder = createRecorder({
  game: 'pond-watch', build: 'a30bdae', locale: document.documentElement.lang,
  source: 'human', root: document.querySelector('[data-ga-world]'),
  steps: ['opening', 'float', 'result', 'retry'],
  actions: ['cast', 'reel'],
});

// Call from the disclosed opt-in control when the opening is visible.
function beginRecord({ consent, recover }) {
  if (!recorder.start({ consent, recover })) return;
  recorder.step('opening');
  recorder.frame('opening');
  // If the player also agreed to screenshots, save the full game viewport as opening.png.
}

// Call inside actual input handling, before marking any newly visible step.
function recordAttempt(authoredAction, handlerRan, worked) {
  recorder.action(authoredAction, !handlerRan ? 'rejected' : worked ? 'accepted' : 'failed');
}

// Call on the tester's explicit download action, or after they choose to stop.
function exportRecord() {
  const session = recorder.finish('stopped');
  if (session) downloadSession(session);
}
```

A game-specific input handler reports `accepted` for a meaningful action that worked, `failed` for one that executed and received clear failure feedback, and `rejected` for one the game refused. Use `finish('completed')` when the agreed journey ends or `finish('quit')` when the player chooses the game's quit control. For a retry study, mark retry before finishing. With page-close recovery enabled, `page-left` means the browser reported navigation away or closure. An open draft means there is no observed ending. A forced browser termination can leave an older draft.

Save screenshots manually with a single authored marker ID as the filename, for example `float.png`. After the layout is drawn, mark and capture the same viewport with browser zoom and the scroll position fixed. The overlay includes points from that marker until the next marker, step, resize or scroll. Add a new marker when the camera or controls relocate. Whole-viewport frames can be scaled for display. Leave crops out of the overlay and keep consenting game-only frames in the local QA folder.

## Data and retention

- **Off by default.** Creating the recorder installs no listeners. Only an explicit `start({ consent: true })` starts a session. Use `source: 'scripted'` for any automated run. The recorder stops at five minutes or when the agreed session ends. Use `discard()` to stop and erase its trace.
- **Memory by default.** `downloadSession()` writes JSON through a browser download when the player chooses export. `recover: true` separately enables a recovery copy as JSON in this browser origin's local storage. Enable recovery only on a dedicated trusted playtest origin. Other script on that origin has the same storage access. Recovery drafts stay until erased. It checkpoints and saves on navigation, when that event is delivered. If `recoveryStatus()` is `unavailable`, use the explicit export before leaving. On a stable testing URL, use `localSessions()` to recover drafts and `eraseLocalSession(key)` or browser site-data settings to delete them. Delete the recovery copy once the tester agrees the export is saved.
- **Minimal events.** The trace contains authored IDs, relative times, viewport dimensions, visibility and coarse viewport cells (32 × 32). Pointer dwell is sampled every 500 ms where a mouse or pen last moved in the game. Touch contributes taps. The recorder reads no typed text, labels, cookies, URL, player ID, audio, or game state and starts no network requests. Keep exports, screenshots and notes local, with a retention deadline agreed at the start.
- **Comparable measures.** First action is the first explicit attempt, even if it fails. Use visible elapsed time for the headline, with wall time on the timeline for matching notes. The initial trace has room for 2,400 events. Overflow marks the evidence partial and visible time ends at the last sampled event.

## Review locally

From the repository or package root, run this command and open the printed loopback URL.

```sh
node harness/skills/ga-playtest-research/viewer/serve.mjs
```

Import the session JSON and add the game screenshots by their marker filenames. The viewer serves only its own files and reads the selected session and images locally in the browser. Use the time slider or choose an event or flagged moment. Use the screenshot menu to jump directly to a marker.

| Signal | Default diagnostic |
| --- | --- |
| Idle stretch | At least 10 seconds of visible play without a recorded click, tap or gameplay attempt. Step and viewport boundaries start a new stretch. |
| Repeated failure | Three failed or rejected attempts of the same action within five seconds, with no successful attempt or different action in between. |
| Rapid clicks or taps | Four clicks or taps within 1.2 seconds in the same or neighboring cells around the first click. |
| Pointer dwell | Mouse or pen dwell sampled during visible play. On touch, read the taps instead. |
| Quit or page left | Explicit quit and observed navigation are separate signals. Review the last recorded step and ask why they stopped. |
| Steps reached | First time the step was seen, visits, and accepted, failed and rejected attempts by step. Include unreached steps. |

To generate the same data used by the viewer as JSON on the command line:

```sh
node --input-type=module -e '
  import { readFileSync } from "node:fs";
  import { parseSession, summarizeSession } from "./harness/cli/lib/telemetry.mjs";
  console.log(JSON.stringify(summarizeSession(parseSession(readFileSync(process.argv[1], "utf8"))), null, 2));
' /path/to/playtest.json
```
