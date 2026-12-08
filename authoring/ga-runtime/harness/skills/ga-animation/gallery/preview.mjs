import { cp, mkdir, mkdtemp } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '../../../cli/lib/runtime.mjs';
import { buildStyleGallery } from '../../../cli/lib/styles.mjs';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const temporary = path.join(root, '.ga-tmp');
await mkdir(temporary, { recursive: true });
const preview = await mkdtemp(path.join(temporary, 'motion-workshop-'));
const { warnings } = await buildStyleGallery(root, { dest: path.join(preview, 'styles') });
for (const warning of warnings) console.warn(warning);
const skill = 'harness/skills/ga-animation';
for (const dir of ['gallery', 'kit']) {
  await cp(path.join(root, skill, dir), path.join(preview, skill, dir), { recursive: true });
}
const server = await serve(preview);
console.log(server.base + '/' + skill + '/gallery/');
