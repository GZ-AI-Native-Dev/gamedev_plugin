# Animated character families

Both models use the same native clip names and ship with their own skinned meshes, bones,
textures and animations. Load the whole GLB. 3D renderer runs the clips using the original
bindings. Use `kayKitClips` in [actors.js](../actors.js) and check the reach, foot plant and
facing under the intended game camera. For other models from a family, inspect the exact
export's clip list before reusing the binding.

| Sample | Original model | Licence | Original revision |
| --- | --- | --- | --- |
| `Knight.glb` | Kay Lousberg, adventurer collection, version 1.0, `addons/kaykit_character_pack_adventures/Characters/gltf/Knight.glb` | [CC0 1.0](../../../../../THIRD_PARTY_NOTICES.md#kaykit-adventurers) | [672074b73ba276876a19e8816ecdc5241817ab47](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0/tree/672074b73ba276876a19e8816ecdc5241817ab47) |
| `Skeleton_Warrior.glb` | Kay Lousberg, skeleton collection, version 1.0, `addons/kaykit_character_pack_skeletons/Characters/gltf/Skeleton_Warrior.glb` | [CC0 1.0](../../../../../THIRD_PARTY_NOTICES.md#kaykit-skeletons) | [15b62b9bad122f72926c10fb14d622c73819fa54](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0/tree/15b62b9bad122f72926c10fb14d622c73819fa54) |

The samples retain `Idle`, `Walking_A`, `Interact`, `Hit_A` and `Cheer`. The kit removed
unused animations and optimized both files with the model optimizer 4.5.1
(`prune`, then `weld`, `resample`, `dedup` and `prune`). Their respective sizes are
523,568 and 529,392 bytes. No extension decoder is required. If one fits the game, copy that
GLB and the applicable terms from the root notices, and add a manifest asset with `source.kind: "reuse"`,
`source.author: "Kay Lousberg"`, the pinned file URL and `source.license: "CC0-1.0"`.

An alternate animated knight collection is available under CC0. Export an animated native mesh
and its embedded clips together, read the exported names, and map only those exact names.
The workshop verifies the two bundled character samples above. [Alternate knight model](https://quaternius.com/packs/knightcharacter.html)
