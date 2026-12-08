# Open asset families

The licence column quotes each source and gives
the identifier to record in `game/assets/manifest.json`. Use the listed release as a starting point
and verify the exact files you download against its licence and bundled notices.

| Family and author | Licence as published | Use in the game and style fit | Publisher or author page |
|---|---|---|---|
| Pixel Adventure 1, the credited sprite author | “CC0” · `CC0` | Animated 2D protagonists, pickups and terrain tiles in one bright, chunky pixel family. Strong fit for a full-screen sidescroller or arcade traversal game. | [Pixel Adventure 1](https://pixelfrog-assets.itch.io/pixel-adventure-1) |
| Pixel Adventure 2, the credited sprite author | “CC0” · `CC0` | Animated enemies in the same pixel scale as Pack 1. Choose actors whose movement and silhouettes make their behaviour readable across a room. | [Pixel Adventure 2](https://pixelfrog-assets.itch.io/pixel-adventure-2) |
| Kings and Pigs, the credited sprite author | “CC0” · `CC0` | A separate castle family with animated actors, decorations, interactables and tiles. Use its stone-and-wood vocabulary for a compact fortress with readable doors, platforms and hazards. | [Kings and Pigs](https://pixelfrog-assets.itch.io/kings-and-pigs) |
| Ultimate Animated Character Pack, the alternate character collection | “CC0” · `CC0` | Low-poly animated cast for an elevated third-person camera, a diorama RPG or a tactics scene. Convert the rigged interchange or native scene files to runtime GLB and inspect each chosen clip and its foot placement. | [Ultimate Animated Character Pack](https://quaternius.com/packs/ultimatedanimatedcharacter.html) |
| Ultimate Modular Ruins Pack, the alternate character collection | “CC0” · `CC0` | Low-poly dungeon modules, props and one animated character for a coherent kit. Compose original room layouts from repeated arches, masonry and ground modules. | [Ultimate Modular Ruins Pack](https://quaternius.com/packs/ultimatemodularruins.html) |
| Animated Cute Fish Pack, the alternate character collection | “CC0” · `CC0` | Animated low-poly fish with rods and lures for a stylized fishing world. Select silhouettes and movement patterns that read under the water at the actual camera angle. | [Animated Cute Fish Pack](https://quaternius.com/packs/cutefish.html) |
| Fantasy Props MegaKit, the alternate character collection | “CC0 License” · `CC0` for the base release | Low-poly tools, stalls, furniture and containers with shared textures. Build a coherent market or workshop and rig the props players can open, move or break. | [Fantasy Props MegaKit](https://quaternius.com/packs/fantasypropsmegakit.html) |
| Universal Animation Library, the alternate character collection | “CC0 License” · `CC0` for the base release | Humanoid motion library for a compatible or retargeted low-poly rig. Set character scale, check the first and last frame of loops and confirm root motion against the game's movement rules. | [Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary.html) |
| Wood Planks Dirt and Rocky Terrain 02, an open texture and model collection | “CC0 License” on both pages · `CC0` | PBR wood and rocky ground with albedo, normal and roughness maps. Fit a grounded dock, workshop or outdoor map. Use smaller derivatives sized for the camera's texel density. | [Wood Planks Dirt](https://polyhaven.com/a/wood_planks_dirt), [Rocky Terrain 02](https://polyhaven.com/a/rocky_terrain_02) |
| Cloud Layers, Greg Zaal / an open texture and model collection | “CC0 License” · `CC0` | Open-air HDRI for a sunlit waterside, farm or driving scene. Use a small environment map for ambient reflections and align the direct key to the sky. | [Cloud Layers](https://polyhaven.com/a/cloud_layers) |
| an icon catalogue, credit each icon's author | “CC BY 3.0” · `CC-BY-3.0` | Monochrome SVG silhouettes for in-world tools, etched gauges and compact HUDs. Choose symbols from one visual family and place them inside the game's own frames and materials. | [an icon catalogue licence and author guide](https://game-icons.net/about.html), [example by Delapouite](https://game-icons.net/1x1/delapouite/fishing-pole.html) |
| Atkinson Hyperlegible, Braille Institute | `OFL-1.1` | Distinct numerals and letterforms for captions, dials and small controls in a contemporary, readable sans. Use the distributed web fonts and keep the bundled OFL notice. | [Project and web fonts](https://github.com/googlefonts/atkinson-hyperlegible/blob/main/README.md), [OFL.txt](https://raw.githubusercontent.com/googlefonts/atkinson-hyperlegible/main/OFL.txt) |
| 512 Sound Effects (8-bit style), the credited audio author | “CC0” · `CC0` for this submission | Related retro attacks, pickups and effects for pixel arcade or tactics. Pick a small tonal family so cues for hits, alerts and rewards stay distinct. | [Author's 512-sound release](https://opengameart.org/content/512-sound-effects-8-bit-style) |
| 1000 Retro Sound Effects, the credited audio author | “CC BY 4.0” · `CC-BY-4.0` | Expanded retro cues for a larger action game. Credit this release under its own terms when using files from it. | [Author's 1,000-sound release](https://subspaceaudio.itch.io/1000-retro-sound-effects) |
| Footsteps, GboxMikeFozzy | “CC0” · `CC0` | Six recorded footfalls for grounded interiors, tunnels or close-camera exploration. Alternate variants at each foot plant. | [Author's Footsteps release](https://opengameart.org/content/footsteps-0) |
| Short Loops Background Music Pack, hernandack | “CC0” · `CC0` | Short Ogg loops for electronic, gentle fantasy or swing cues. Pair one palette of instruments with quiet play and the next escalation, and audition the loop seam in the browser. | [Author's Short Loops release](https://opengameart.org/content/short-loops-background-music-pack) |
| 8-bit Music Pack (Loopable), CodeManu | “CC-BY 3.0” · `CC-BY-3.0` | Loopable NES-style music for a bold pixel or arcade game. Choose matching tracks for exploration and the big payoff without masking short interaction sounds. | [Author's 8-bit Music Pack](https://opengameart.org/content/8-bit-music-pack-loopable) |

Use one base family for the playable cast and world wherever it covers both. Assemble a style frame
at gameplay zoom before importing the rest of the set. Every role should have a recognizable
silhouette at that size, including against the busiest background. Frame the tiles and props around
what players can touch and use the HUD's materials on the world objects it refers to. Treat an asset
pack's preview scenes as a catalogue and build your own level composition.

For CC-BY files, put the asset title, original author, source, licence link and your changes in
the workspace root `THIRD_PARTY_NOTICES.md`. Keep the original notices supplied with OFL and other
redistributed packages.
A download host's site terms, paid tier or collection tags can differ from the licence on the
particular file. [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
