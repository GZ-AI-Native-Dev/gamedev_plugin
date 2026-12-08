// ga init copies each template independently and its server rejects symlinks.
import { copyFile, readFile, mkdir } from 'node:fs/promises';

const check = process.argv.includes('--check');
for (const [starter, adapter] of [['scene', 'phaser.js'], ['3d', 'three.js']]) {
  const target = new URL(`../../../../kits/engine-templates/${starter}/game/life/`, import.meta.url);
  if (!check) await mkdir(target, { recursive: true });
  for (const file of ['cast.js', 'stage.js', adapter]) {
    const source = new URL(file, import.meta.url);
    const shipped = new URL(file, target);
    if (!check) await copyFile(source, shipped);
    else if (!(await readFile(source)).equals(await readFile(shipped))) {
      console.error(`${starter}/game/life/${file} differs from the kit`);
      process.exitCode = 1;
    }
  }
}
