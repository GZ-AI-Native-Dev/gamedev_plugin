// Pass the original CC0 Knight.glb from the pinned revision in the assets manifest.
import { NodeIO, PropertyType } from '@gltf-transform/core';
import { dedup, prune, resample, weld } from '@gltf-transform/functions';
import { readFile, writeFile } from 'node:fs/promises';

if (!process.argv[2]) throw new Error('Usage: node build-traveler.mjs ORIGINAL_KNIGHT.glb [--check]');
const clips = new Set(['Idle', 'Walking_A', 'Running_A', 'Jump_Start', 'Jump_Idle', 'Jump_Land', 'Cheer']);
const io = new NodeIO();
const document = await io.read(process.argv[2]);
const sourceSamplers = document.getRoot().listAnimations().flatMap((animation) => animation.listSamplers());
const props = /^(1H_|2H_|Badge_Shield|Rectangle_Shield|Round_Shield|Spike_Shield)/;
for (const node of document.getRoot().listNodes()) {
  if (props.test(node.getName())) node.dispose();
  // Keep the lower legs readable from the shoulder camera.
  if (node.getName() === 'Knight_Cape') node.setScale([1, 0.57, 1]);
}
for (const animation of document.getRoot().listAnimations()) {
  if (!clips.delete(animation.getName())) {
    animation.dispose();
    continue;
  }
  for (const channel of animation.listChannels()) {
    const target = channel.getTargetNode();
    if (!target || /^(control|IK|pole)|IK[.]/i.test(target.getName())) channel.dispose();
  }
}
const retainedSamplers = new Set(document.getRoot().listAnimations()
  .flatMap((animation) => animation.listChannels().map((channel) => channel.getSampler())));
for (const sampler of sourceSamplers) {
  if (!retainedSamplers.has(sampler)) sampler.dispose();
}
if (clips.size) throw new Error(`Missing native clips: ${[...clips].join(', ')}`);
await document.transform(weld(), resample(), dedup(), prune({ keepAttributes: true,
  propertyTypes: [PropertyType.ACCESSOR, PropertyType.BUFFER, PropertyType.MESH, PropertyType.SKIN,
    PropertyType.TEXTURE, PropertyType.MATERIAL, PropertyType.ANIMATION] }));
const target = new URL('../game/vendor/kaykit/Traveler.glb', import.meta.url);
const result = Buffer.from(await io.writeBinary(document));
if (process.argv.includes('--check')) {
  if (!result.equals(await readFile(target))) throw new Error('Shipped Traveler.glb differs from the rebuilt asset');
} else {
  await writeFile(target, result);
}
