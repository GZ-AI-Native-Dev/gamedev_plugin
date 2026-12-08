# Rigger and animator tool paths

The animator owns the key poses, contact frame, blended return and motion-reduced pose. The
rigger owns pivots, attachment points and exports. A single role can own both. At the first
asset handoff, keep one playable actor and prop visible and record the actual source path and
licence, idle/travel/work/react/celebrate bindings, foot and grip anchors, unit scale, view,
and normal and reduced contact captures.

| Plan path | Use when | Handoff and fallback |
| --- | --- | --- |
| `blender-rig` | Custom 3D deformation or a new skeleton, with a compatible 3D editor and a measured import/export path. | Export a static in-place glTF root with named native clips. Verify clip names and sockets in the browser. If unavailable, use a suitable licensed rig with native clips or use the parts rig. |
| `engine-motion` | The selected engine has a working browser export. | Wire the same state names in its animation tools and show the browser build. Use the atlas or parts recipe if the native path cannot export. |
| `code-motion` with native GLB | The browser path has WebGL2, 3D renderer and an approved GLB whose clips target its own rig. | Map the embedded names once. No external editor build is needed for the shipped families. If import, style fit or rendering fails, use the target style's atlas or Canvas parts. |
| `code-motion` with sprite atlas | Canvas or `phaser` can load a compatible sheet, or the artist can draw one on the native grid. | Deliver an atlas, per-state cumulative durations, still frames, planted pivots and relevant facings. Bake a parts rig to a sheet when state drawings are missing. |
| `code-motion` with procedural parts | A tool, hand or foot needs to touch things and the host can author it in Canvas. | Deliver layered parts with local pivots, a proved grip and stable foot. Use a static contact frame when the player requests reduced motion. |

Use the same rules events and observable results across the selected paths. On a host without
browser execution, deliver the source and mark visual verification pending. Review the actual
resolved browser path at slice size before extending the cast.
