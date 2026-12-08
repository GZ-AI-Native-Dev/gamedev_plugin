# The web audio platform: autoplay, devices, formats, budgets

## Autoplay policy and the unlock

- The Web Audio API 1.1 draft says a new `AudioContext` always begins `suspended`, and the user
  agent may allow it to start only once the page has **sticky activation** (the user has
  interacted).
- In the default verification browser (media from major version 66, Web Audio from 71), a context created
  before a user gesture starts `suspended`; call `resume()` from a gesture handler, or create
  the context inside it. Muted autoplay is always allowed; autoplay with sound needs prior
  interaction (or, on desktop, high Media Engagement Index; on mobile, an installed PWA).
- Browser API documentation: user interaction means clicking, tapping or pressing keys; `play()` on media returns a
  promise that rejects with `NotAllowedError` when blocked; `navigator.getAutoplayPolicy(
  'audiocontext' | 'mediaelement')` returns `allowed`, `allowed-muted` or `disallowed` where
  supported. Feature-detect the method.

**Pattern for the first interaction:**

```js
const audio = GAAudio.create();
audio.bindUnlock(document, () => audio.music.start());
languageButton.addEventListener('click', () => {
  updateLanguageAndDraw();
  audio.play('tick');
});
```

The kit listens for a trusted `click` or `keydown` in capture phase and schedules a timer
from `requestAnimationFrame`. The input handler can update the screen before the browser
creates the context and builds the mixer. The first ordinary cue waits for startup and its
caption is available immediately. Start optional beds and decoding from the ready callback.
For a custom mixer, use the same animation-frame-then-timer pattern and deduplicate pending
startup. Web Audio can use sticky user activation. Check playback on the target device.
[Autoplay policy](https://developer.chrome.com/blog/autoplay#web_audio),
[User activation in an alternate browser engine](https://webkit.org/blog/13862/the-user-activation-api/).

**Measured in the headless browser (browser automation 1.65.1, 2026-11-30):** with the default launch
flags, a context created on load reports `suspended`, and becomes `running` after a trusted
mouse click (`page.mouse.click`). Passing `--autoplay-policy=user-gesture-required` or
`no-user-gesture-required` made the same context start `running` with no gesture, so tests
must use the default flags. The automation calls `page.evaluate`, `waitForFunction`,
`waitForSelector` and `locator.boundingBox` call granted the page user activation (observed
`navigator.userActivation.hasBeenActive` flipping right after the call), so an autoplay test
must not run page script before its first trusted click. See `automated-checks.md`.

## Audio on mobile

- Browser bug reports (237322 and related) describe Web Audio being muted by the iPhone ring /
  silent switch because the default audio session type is ambient, and report that setting
  `navigator.audioSession.type = 'playback'` (mobile browser on system version 17 or newer) makes it play. The Audio
  Session draft (2024-11-13) defines `auto`, `playback`, `transient`, `transient-solo`,
  `ambient`, `play-and-record`. The ambient session mixes with other audio. Keep the default
  to respect the silent switch and make the game fully playable muted. Offer `playback` if sound
  is essential and the person asked. Behaviour on current iOS is
  **unverified first-hand** (bug threads, not documentation).
- Contexts are suspended when the page is backgrounded on iOS (bug reports); resume on
  `visibilitychange` back to visible.
- Older versions of the browser expose `webkitAudioContext` on old versions; `window.AudioContext ||
  window.webkitAudioContext`.

## Tab visibility

Suspend the context when `document.hidden` becomes true and resume when visible (the kit does).
It saves battery, stops music leaking from a background tab, and avoids the beds drifting out
of sync with a paused `requestAnimationFrame` loop. The headless browser does not report a
background tab as hidden (measured: `bringToFront` on another page left `visibilityState`
`visible`), so the A6 check simulates the event.

## Latency

- `latencyHint: 'interactive'` (the default) asks for the lowest latency without glitches.
- `ctx.baseLatency` (context processing) and `ctx.outputLatency` (to the device; Baseline 2025
  per browser API documentation) estimate the delay to the speaker. The headless browser reported 5.3 ms and 24 ms.
  Bluetooth headphones add far more and cannot be fixed by the page; sync visuals to the
  audio clock only for rhythm games, and offer a calibration offset there.
- After startup, trigger sounds in the input handler or schedule with `start(ctx.currentTime + dt)`.
  The deferred task is for initial context and mixer creation.

## Files: when code is not enough

Use recorded or generated files only for what synthesis does poorly (voices, real-world
recordings that the topic needs, a composed theme the person asked for).

| Use | Format | Settings (practice values, tune per project) |
|---|---|---|
| Short SFX | Opus in WebM/Ogg + MP3 or AAC (MP4) fallback | mono, 48 kHz, 64–96 kbps; decode once to `AudioBuffer` |
| Music loops | Opus + MP3/AAC fallback | stereo, 96–160 kbps; stream long tracks with `<audio>` + `MediaElementAudioSourceNode` |
| Never ship | WAV / uncompressed | (only as source material) |

The codec guide reports Opus from `chromium` 33 and `firefox` 15, and the platform browser at version 11 only in a CAF
container. Use AAC in MP4 or MP3 for compatibility, and do not rely on Vorbis in the platform browser. The guide lists at least
100 ms latency for AAC and MP3 versus 5–66.5 ms for Opus, which matters for gapless loops. browser API documentation Web Audio
best practices: stream long tracks via a media element, fetch and decode short sounds into
buffers. Byte budget (practice, unverified as a norm): keep all audio under ~1.5 MB for a
15-minute web game so first play starts fast on mobile; synthesis costs zero bytes.

**Provenance**: every file goes into `game/assets/manifest.json` with `url`, `author`,
`licence` (as stated on the source page: CC0, CC BY with the attribution text, etc.), and
`requested` quoting the person if it is a pack or generated. CC BY-NC and unclear licences are
not shipped.

## Sources

- web standards documentation, *Web Audio API 1.1*, Working Draft 2026-09-22 (initial `suspended` state, "allowed to
  start", sticky activation, `latencyHint` categories). w3.org/TR/webaudio-1.1/
- [Autoplay policy](https://developer.chrome.com/blog/autoplay): versions 66 and 71, gesture + `resume()`, media engagement and test switches.
- browser API documentation, "Autoplay guide for media and Web Audio APIs"; "Web Audio API best practices";
  "AudioContext.outputLatency"; "Web audio codec guide" (developer.mozilla.org).
- web standards documentation, *Audio Session*, Working Draft 2024-11-13. w3.org/TR/audio-session/
- the alternate browser engine Bugzilla 237322 "webaudio api is muted when the iOS ringer is muted" and related
  threads (https://bugs.webkit.org/show_bug.cgi?id=237322); secondary, behaviour unverified on device.
- Local measurements from the audio probe and scratch tests using the default browser and automation package version 1.65.1,
  2026-11-30.
