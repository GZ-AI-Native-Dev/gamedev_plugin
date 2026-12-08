// Skills must stay host-neutral: frontmatter is exactly name + description, name equals the folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILLS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'skills');
for (const dir of readdirSync(SKILLS)) {
  const f = path.join(SKILLS, dir, 'SKILL.md');
  if (!existsSync(f)) continue;
  test(`skill ${dir} frontmatter`, () => {
    const m = readFileSync(f, 'utf8').match(/^---\n([\s\S]*?)\n---\n/);
    assert.ok(m, 'missing frontmatter');
    const keys = [...m[1].matchAll(/^([a-zA-Z_-]+):/gm)].map((x) => x[1]);
    assert.deepEqual(keys.sort(), ['description', 'name'], `frontmatter keys: ${keys.join(', ')}`);
    assert.equal(m[1].match(/^name:\s*(.+)$/m)[1].trim(), dir);
    const desc = m[1].match(/^description:\s*([\s\S]+)$/m)[1].trim();
    assert.ok(desc.length >= 120 && desc.length <= 1024, `description length ${desc.length}`);
    assert.ok(/Not for/i.test(desc), 'description should say what it is not for');
  });
}
