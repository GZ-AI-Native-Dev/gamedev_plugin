// Original Game-Anything test fixtures. See the adjacent licence.
import { writeFileSync } from 'node:fs';
import path from 'node:path';

const RATE = 48_000;

function wave(seconds, lead, tail, amplitude) {
  const count = RATE * seconds;
  const out = Buffer.alloc(44 + 2 * count);
  out.write('RIFF', 0);
  out.writeUInt32LE(out.length - 8, 4);
  out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(RATE, 24);
  out.writeUInt32LE(RATE * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36);
  out.writeUInt32LE(count * 2, 40);
  for (let i = lead * RATE; i < Math.round((seconds - tail) * RATE); i++) {
    const time = i / RATE - lead;
    // Keep a deliberate pause in the middle of the long fixture.
    if (time > 0.4 && time < 0.55) continue;
    const envelope = Math.min(1, time / 0.004, (seconds - tail - i / RATE) / 0.004);
    const value = Math.sin(time * Math.PI * 2 * 400) * envelope * amplitude;
    out.writeInt16LE(Math.round(value * 32767), 44 + 2 * i);
  }
  return out;
}

export async function writeFixtures(dir, { sharp, Document, NodeIO }) {
  const paths = Object.fromEntries(Object.entries({
    atlas: 'signals.png', model: 'parts.glb', audio: 'cue.wav', short: 'short.wav', silent: 'silent.wav', hero: 'hero.png',
  }).map(([key, file]) => [key, path.join(dir, file)]));
  const rgba = Buffer.alloc(64 * 32 * 4);
  for (const [left, top, right, bottom, color] of [
    [9, 6, 19, 25, [210, 60, 30, 255]], [39, 9, 54, 23, [55, 150, 205, 255]],
  ]) {
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) rgba.set(color, 4 * (y * 64 + x));
    }
  }
  const sheet = sharp(rgba, { raw: { width: 64, height: 32, channels: 4 } });
  await sheet.clone().png().toFile(paths.atlas);
  await sheet.extract({ left: 0, top: 0, width: 32, height: 32 }).png().toFile(paths.hero);

  const doc = new Document();
  const buffer = doc.createBuffer();
  const pixels = Buffer.alloc(96 * 64 * 3);
  for (let i = 0; i < pixels.length; i++) pixels[i] = (i * 83 + (i >> 6)) % 256;
  const image = await sharp(pixels, { raw: { width: 96, height: 64, channels: 3 } }).png().toBuffer();
  const tex = doc.createTexture('Signal enamel').setImage(image).setMimeType('image/png');
  const material = doc.createMaterial('Enamel').setBaseColorTexture(tex);
  const mesh = () => {
    const position = doc.createAccessor().setType('VEC3').setBuffer(buffer)
      .setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0.25, 1, 0, 0, 0, 1]));
    const uv = doc.createAccessor().setType('VEC2').setBuffer(buffer)
      .setArray(new Float32Array([0, 0, 1, 0, 0.25, 1, 0, 0.75]));
    const indices = doc.createAccessor().setType('SCALAR').setBuffer(buffer)
      .setArray(new Uint16Array([0, 1, 2, 0, 2, 3, 0, 3, 1, 1, 3, 2]));
    return doc.createMesh().addPrimitive(doc.createPrimitive()
      .setAttribute('POSITION', position).setAttribute('TEXCOORD_0', uv).setIndices(indices).setMaterial(material));
  };
  const lever = doc.createNode('Lever').setTranslation([2, 1, -1]).setMesh(mesh());
  const base = doc.createNode('Signal <base>').setMesh(mesh()).addChild(lever);
  doc.getRoot().setDefaultScene(doc.createScene('Yard signal').addChild(base));
  await new NodeIO().write(paths.model, doc);
  writeFileSync(paths.audio, wave(1.7, 0.25, 0.35, 0.085));
  writeFileSync(paths.short, wave(0.25, 0.05, 0.06, 0.12));
  writeFileSync(paths.silent, wave(0.25, 0.2, 0.05, 0));
  return paths;
}
