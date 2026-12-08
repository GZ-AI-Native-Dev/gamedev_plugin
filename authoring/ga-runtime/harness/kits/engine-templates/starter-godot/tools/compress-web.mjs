import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { brotliCompress, constants, gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const encode = [
  ['br', promisify(brotliCompress), { params: { [constants.BROTLI_PARAM_QUALITY]: 6 } }],
  ['gz', promisify(gzip), { level: 6 }],
];

for (const name of ['index.wasm', 'index.pck']) {
  const input = process.argv[2] ? pathToFileURL(resolve(process.argv[2], name)) :
    new URL(`../game/web/${name}`, import.meta.url);
  const bytes = await readFile(input);
  const sizes = { raw: bytes.length };
  for (const [ext, compress, options] of encode) {
    const packed = await compress(bytes, options);
    sizes[ext] = packed.length;
    const sidecar = new URL(`${input.href}.${ext}`);
    if (packed.length < bytes.length) {
      const temporary = new URL(`${sidecar.href}.${process.pid}.tmp`);
      try {
        await writeFile(temporary, packed);
        await rename(temporary, sidecar);
      } finally {
        await rm(temporary, { force: true });
      }
    } else {
      await rm(sidecar, { force: true });
    }
  }
  console.log(name, JSON.stringify(sizes));
}
