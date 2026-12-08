# What the best AI-made browser games do (and what we require)

Use the staged production sequence and make the scene and assets original.

1. **A visual target before the scene build.** Follow [art direction §4](../SKILL.md#4-develop-the-approved-direction-in-the-greybox-and-slice)
   for the three style studies, selected desktop and portrait targets, and signature action
   strip. Add turnarounds when the hero props need to read from several angles. Compare live
   frames with both the chosen target and the reference board during polish.
2. **Hero assets as reproducible scripts.** One to three hero assets built by script (model editor → GLB with named parts, or a code parts kit for 2D), verified in the game, optimised
   (using a GLB optimizer); everything else procedural or from one open family.
3. **Visual QA the agent cannot skip.** Desktop and phone screenshots at the art capture's DPR (2× and 3×), diagnostic
   captures (high-contrast pass, draw calls, overdraw), and a short recorded run watched for
   flicker, z-fighting and dead moments (`ga record` when available).
4. **Light first.** One low key light (golden hour, moon, a lamp), layered fog or haze, emissive
   accents, environment reflections (PMREM / RoomEnvironment), then bloom, colour grade,
   vignette and ambient occlusion (pmndrs/postprocessing, N8AO; both permissive licences). The
   strong references are defined by lighting and palette more than by geometry.
5. **Textures and a budget.** Tileable textures or a material atlas baked at build time (or
   vertex colour and triplanar textures without UVs). Keep native resolution for the main
   world and use smaller effect buffers, batched meshes, few shadow-casting lights and LOD
   to meet the performance budget.
6. **A designed shell.** Title screen typography, HUD and transitions are designed, because the
   first screen sets perceived quality.
7. **A separate polish pass** in the production plan, after content, with its own rounds.

Choose libraries by the job. Use a browser renderer and an offline model optimizer for asset staging.
For dense meshes, use a bounding-volume hierarchy for picking. For key art, a GPU path tracer can render a still
without loading into play. Keep the post-processing and physics dependencies local and retain their applicable notices.

Beware staged footage: a clip in a popular article was gameplay from a commercial game, not AI
work. Only use references you or the board actually opened.
