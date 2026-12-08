# Browser measurement

The diagnostic makes two cold visits to the package's normal browser URL, using the default locale and seed 17. The laptop uses 1280 × 800 at 1× and runs the host CPU at full speed. The phone uses 390 × 844 at 2× with touch and a 4× CPU slowdown applied using the browser’s profiling interface. Both use the same local server. Record the verification browser version and GPU renderer from the report when comparing builds. Set `GA_CHROMIUM_CHANNEL=chrome` when installed browser profiling is the browser you want to measure. [the verification browser CPU emulation](https://chromedevtools.github.io/devtools-protocol/tot/Emulation/#method-setCPUThrottlingRate)

## Pick the route

The default route takes the first reachable non-idle `data-ga-action` control. Set `perf.actions` in `ga.json` to choose up to 12 legal control IDs in order. Include a move that puts the scene under the load you want to test. The laptop clicks and the phone taps. The sample checks that state changed during the route. A blocked route leaves play timing pending. Record a second route for a different pressure point and keep results distinct. A route follows the live controls and their timing.

For a canvas, opening splash or deferred view, mark the first frame with the actual scene drawn and its first control enabled. Declare the mark required so a splash alone cannot stand in for the game.

```json
{
  "perf": {
    "seed": 17,
    "firstFrameMark": true,
    "actions": ["send-out", "raise-sail"]
  }
}
```

```js
paintOpeningWorld();
enableFirstControl();
performance.mark('ga:first-playable-frame');
```

The opening timer reports the latest of first contentful paint, the Game API plus two animation frames, and the mark when supplied. With a required but missing mark, the result is pending. The unmarked timer is an approximation for packages whose API appears before their world is ready. A complete idle or play sample captures at least 72 consecutive animation-frame intervals. The play sample starts before input and stays open until the route finishes. If a sample times out, 24 or more intervals can show an overage and a passing result still needs a complete sample. p95 is the nearest-rank 95th percentile of frame intervals. The report includes the slowest interval because a rare hitch can fall outside p95. These are browser scheduling measurements. Use a trace to attribute CPU or GPU work. [Paint Timing](https://w3c.github.io/paint-timing/)

## Read bytes and counters

- Opening bytes count response bodies for HTTP requests started by the first playable frame. Requests already in flight have up to 2.5 seconds to finish after the opening is detected. The isolated context disables the cache and blocks service workers. The report lists actual received body bytes, decoded bytes, the eight largest responses and missing bodies.
- The gzip and Brotli targets use per-response estimates from decoded bodies at gzip level 6 and Brotli quality 4. Source code, text formats and known compressible exports get compressed when smaller. Compressed media and unknown binary formats keep their decoded body size in the estimate. JavaScript and assets use decoded body sizes. Assets include fetched game data, media and other binaries. HTML, CSS, JavaScript and WebAssembly have separate treatment in the byte totals. Inline assets count inside their containing response. Requests started after the opening and streaming traffic outside HTTP response bodies are outside this number. Compare deployed response headers and a real network when diagnosing a slow download. [browser automation request timing and sizes](https://playwright.dev/docs/api/class-request)
- For 3D, the game supplies `window.__GA_PERF__()` and returns `{ drawCalls, instances, textureBytes }` from the last completed render frame. Other renderers can supply the same counters. The diagnostic compares the largest observed value across idle and play. Draw calls include scene, shadow and post-processing passes. Instances count submissions of instanced objects, summed across draws. Texture bytes estimate allocated GPU texture storage, including mip levels, faces, layers and render targets. Missing data remains pending. A known overage stays visible even when other counters or opening resources are missing.

## Starting targets

These are harness diagnostic targets for an opening and short play sample. Set the dimension from `look.dimension`. Packages without this field use 3D when `engine` is `3d`, or 2D otherwise. The strictest applicable startup limit wins. The table shows laptop / phone and uses KiB for transfer and decoded body sizes.

| Dimension | First frame (ms) | Gzip (KiB) | Brotli (KiB) | JS (KiB) | Assets (KiB) | p95 idle and play (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2D | 1500 / 2400 | 2500 / 1750 | 2400 / 1650 | 750 / 600 | 3000 / 2200 | 25 / 34 |
| 2.5D | 1800 / 3000 | 3400 / 2400 | 3200 / 2250 | 1100 / 900 | 4400 / 3200 | 25 / 34 |
| 3D | 2200 / 3800 | 4800 / 3350 | 4550 / 3150 | 1700 / 1400 | 6500 / 4800 | 25 / 34 |

| Template and workflow | First frame (ms) | Gzip (KiB) | Brotli (KiB) | JS (KiB) | Assets (KiB) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Room management · `management-sim` | 1550 / 2600 | 2600 / 1850 | 2450 / 1750 | 850 / 700 | 3500 / 2500 |
| Card roguelite · `roguelite-run` | 1350 / 2100 | 1900 / 1250 | 1800 / 1200 | 600 / 450 | 2500 / 1600 |
| Builder sandbox · `builder-route` | 1500 / 2300 | 2200 / 1450 | 2050 / 1350 | 700 / 550 | 2700 / 1900 |

| Dimension | Draw calls per frame | Instanced submissions per frame | Texture memory (MiB) |
| --- | ---: | ---: | ---: |
| 2D with counters | 180 / 100 | 3000 / 1500 | 64 / 32 |
| 2.5D with counters | 280 / 150 | 5000 / 2500 | 96 / 48 |
| 3D | 400 / 200 | 8000 / 4000 | 128 / 64 |

Compare repeated runs on the same host before treating a marginal difference as a regression. If a shared machine is busy, rerun once when idle. If the verification browser reports software rendering, gather another run on an available hardware-backed browser and keep both results with their renderer labels.
