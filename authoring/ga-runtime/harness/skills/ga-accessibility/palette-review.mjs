import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { contrastByVision, simulateRgb, VISION_MODES, A11Y_VIEWPORTS } from '../../cli/lib/a11y.mjs';
import { listStylePacks, stylePackDigest } from '../../cli/lib/styles.mjs';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const rgb = (hex) => hex.slice(1).match(/../g).map((part) => parseInt(part, 16));
const hex = (rgb) => '#' + rgb.map((value) => value.toString(16).padStart(2, '0')).join('');
const comparisons = [
  ['ink', 'surface', 4.5],
  ['on-accent', 'accent', 4.5],
  ['danger', 'surface', 3],
  ['success', 'surface', 3],
  ['danger', 'success', 3],
];

function auditPalette(palette) {
  const values = Object.fromEntries(Object.entries(palette).map(([role, color]) => [role, rgb(color)]));
  return {
    simulated: Object.fromEntries(VISION_MODES.map((mode) => [mode,
      Object.fromEntries(Object.entries(values).map(([role, color]) => [role, hex(simulateRgb(color, mode))]))])),
    contrasts: comparisons.map(([foreground, background, minimum]) => {
      const ratios = contrastByVision(values[foreground], values[background]);
      const failing = Object.keys(ratios).filter((mode) => ratios[mode] < minimum);
      return { foreground, background, minimum, ratios, failing };
    }),
  };
}

const frames = [
  ...['desktop', 'phone'].flatMap((view) => ['en', 'zh-CN'].map((lang) => ({
    name: `first-${view}-${lang}`,
    area: A11Y_VIEWPORTS[view],
  }))),
  ...['mid-play', 'result'].map((name) => ({ name, area: A11Y_VIEWPORTS.desktop })),
];

async function simulateFrame(source, outputDir, { name, area }) {
  const { data, info } = await sharp(source).toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== area.width || info.height !== area.height) {
    throw new Error(`${source} is ${info.width}×${info.height}, expected ${area.width}×${area.height}`);
  }
  const variants = [];
  for (const mode of VISION_MODES) {
    const pixels = Buffer.alloc(data.length);
    for (let offset = 0; offset < data.length; offset += 3) {
      const [r, g, b] = simulateRgb([data[offset], data[offset + 1], data[offset + 2]], mode);
      pixels[offset] = r;
      pixels[offset + 1] = g;
      pixels[offset + 2] = b;
    }
    const file = path.join(outputDir, `${name}-${mode}.png`);
    await sharp(pixels, { raw: info }).png().toFile(file);
    variants.push({ mode, file });
  }
  return { source, variants };
}

async function review() {
  const [captureDir, receipt, outputDir, referenceDir] = process.argv.slice(2).map((value) => path.resolve(value));
  if (!outputDir) {
    throw new Error('Usage: node harness/skills/ga-accessibility/palette-review.mjs <captures> <gallery.json> <new-output-dir> [reference-jpegs]');
  }
  const overrides = JSON.parse(await readFile(new URL('./references/palette-overrides.json', import.meta.url), 'utf8'));
  const { packs: capturedPacks } = JSON.parse(await readFile(receipt, 'utf8'));
  const packs = listStylePacks(repo);
  for (const { id } of packs) {
    if (capturedPacks.find((pack) => pack.id === id)?.sampleDigest !== stylePackDigest(repo, id)) {
      throw new Error(`${id}: sample changed or receipt missing; capture the current gallery`);
    }
  }
  await mkdir(outputDir);
  const rows = [];
  for (const pack of packs) {
    const { id, tokens: { palette }, references } = pack;
    if (!overrides[id]) throw new Error(`${id}: add an accessibility palette`);
    const output = path.join(outputDir, id);
    await mkdir(output);
    const source = path.join(captureDir, id);
    const images = [];
    for (const frame of frames) {
      images.push(await simulateFrame(path.join(source, `${frame.name}.png`), output, frame));
    }
    const original = auditPalette(palette);
    const proposed = auditPalette({ ...palette, ...overrides[id] });
    const failedPairs = (audit) => audit.contrasts.filter(({ failing }) => failing.length)
      .map(({ foreground, background }) => `${foreground}/${background}`);
    let referenceBoard;
    if (referenceDir) {
      const panes = await Promise.all([images[0].source, path.join(referenceDir, `${id}.jpg`)]
        .map((file) => sharp(file).resize(640, 400, { fit: 'contain', background: '#181818' }).toBuffer()));
      referenceBoard = path.join(output, 'sample-and-reference.jpg');
      await sharp({ create: { width: 1284, height: 400, channels: 3, background: '#181818' } })
        .composite([{ input: panes[0], left: 0, top: 0 }, { input: panes[1], left: 644, top: 0 }])
        .jpeg({ quality: 92 }).toFile(referenceBoard);
    }
    rows.push({ id, original, proposed, overrides: overrides[id], images, references, referenceBoard });
    const failures = failedPairs(proposed);
    console.log(`${id}: ${images.length} frames × ${VISION_MODES.length} · current ${failedPairs(original).join(', ') || 'clear'} · proposed ${failures.join(', ') || 'clear'}`);
    if (failures.length) process.exitCode = 1;
  }
  await writeFile(path.join(outputDir, 'palette-review.json'), JSON.stringify(rows, null, 2) + '\n');
}

review().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
