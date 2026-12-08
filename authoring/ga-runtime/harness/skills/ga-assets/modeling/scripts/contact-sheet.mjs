import path from 'node:path';
import sharp from 'sharp';

const [source, destination] = process.argv.slice(2);
if (!source || !destination) {
  console.error('Usage: node contact-sheet.mjs <view directory> <contact.png>');
  process.exitCode = 2;
} else {
  const size = 240;
  const caption = 24;
  const gaps = 4;
  const views = [];
  for (const [row, mode] of ['material', 'clay'].entries()) {
    for (const [col, angle] of ['045', '135', '225', '315'].entries()) {
      const sourceFile = path.join(source, `${mode}-${angle}.png`);
      const image = await sharp(sourceFile).resize(size, size).png().toBuffer();
      const label = Buffer.from(`<svg width="${size}" height="${caption}">
        <rect width="100%" height="100%" fill="#23373a"/>
        <text x="8" y="16" fill="#fff1cb" font-family="sans-serif" font-size="13">${mode} · ${angle}°</text>
      </svg>`);
      const left = col * (size + gaps);
      const top = row * (size + caption + gaps);
      views.push({ input: image, top, left }, { input: label, top: top + size, left });
    }
  }
  await sharp({ create: { width: 4 * size + 3 * gaps, height: 2 * (size + caption) + gaps,
    channels: 3, background: '#131f20' } }).composite(views).png().toFile(destination);
}
