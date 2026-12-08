`kit.css` provides eight DOM components shared by the Canvas, `phaser` and 3D renderer hosts.
`tokens.css`, `theme.css` and the pinned fonts give them each pack's skin. The markup belongs
to the game so a `phaser` HUD can use semantic buttons as readily as a DOM-only world.

`engines.mjs` exports the matching `phaser` color and Graphics plate recipe, text family and
timing. The 3D renderer adapter provides role colors, materials, key and fill, and reduced-motion
duration. Import the generated `tokens.mjs` to pass the same values used by the HTML kit.
