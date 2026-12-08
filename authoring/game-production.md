# DSH game production guide

Adapted from the rendering, development and production sections of GameDevMind.
https://github.com/gonglei007/GameDevMind

- Reference: record observed in-game opening, HUD, action feedback and end or pause state. State what could not be observed. Ignore the host website shell. Keep the design and assets original.
- Rendering: an explicitly requested 3D game needs a WebGL perspective camera, depth-tested geometry, shaded materials and visible character animation. A projection drawn into a 2D canvas does not meet that requirement.
- UX: show the objective and main control before the first round. Keep HUD text high contrast and the play area clear. Give hazards distinct outlines and show the controls for keyboard and touch when relevant.
- Runtime: use local relative dependencies, cap pixel density, reuse geometry, separate game state from rendering, and reset round state on restart.
- Delivery: open the Workbench URL and check readable onboarding, accepted input and restart, on desktop and narrow screens. Record manual observations separately from browser assertions.
