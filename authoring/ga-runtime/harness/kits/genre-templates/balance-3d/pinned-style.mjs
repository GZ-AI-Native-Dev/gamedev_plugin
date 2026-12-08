import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const json = (value) => JSON.stringify(value, null, 2) + '\n';
const roles = 'sky surface ink accent on-accent danger success mid night ground'.split(' ');
const props = (names, values, suffix = '') => names.map((name, i) => '  --ga-' + name + ': ' + values[i] + suffix + ';').join('\n');

function tokensSheet(pack, { palette, type, spacing, radii, border, shadow, motion }, assets) {
  const fallback = type.serif ? '"Songti SC", "Noto Serif CJK SC", serif' : '"PingFang SC", "Noto Sans CJK SC", system-ui, sans-serif';
  return `@font-face { font-family: ${JSON.stringify(type.family)}; src: url("../assets/${assets}/display.woff2") format("woff2"); font-weight: ${type.weight}; font-display: swap; }
:root {
  --ga-pack: ${pack.id};
${props(roles, roles.map((role) => palette[role]))}
  --ga-font: ${JSON.stringify(type.family)}, ${fallback};
  --ga-weight: ${type.weight};
${props(['type-small', 'type-body', 'type-label', 'type-title', 'type-display'], type.scale, 'px')}
  --ga-type-readable: max(var(--ga-type-body), 18px);
${props(['space-xs', 'space-sm', 'space-md', 'space-lg', 'space-xl'], spacing, 'px')}
${props(['radius-action', 'radius-edge'], radii, 'px')}
  --ga-radius-icon: 50%;
  --ga-type-fluid-title: clamp(var(--ga-type-label), 4vw, var(--ga-type-title));
  --ga-type-fluid-display: clamp(var(--ga-type-title), 6vw, var(--ga-type-display));
  --ga-type-ceremony: clamp(var(--ga-type-title), 10vw, var(--ga-type-display));
  --ga-border: ${border}px;
  --ga-shadow: ${shadow};
  --ga-ease: ${motion.ease};
${props(['fast', 'action', 'idle'], [motion.fastMs, motion.actionMs, motion.idleMs], 'ms')}
}
`;
}

// Template initialization is synchronous. The canonical CLI installer builds this
// same kit with an asynchronous fetch path for pins absent from the checkout.
export function pinnedStyleFiles(repo, pack) {
  const styles = path.join(repo, 'harness/kits/style-packs');
  const assetPath = 'style-' + pack.id;
  const tokens = { ...pack.tokens, palette: { ...pack.tokens.palette }, motion: pack.motion, style: pack.style };
  const kit = {
    'tokens.css': tokensSheet(pack, tokens, assetPath),
    'tokens.mjs': 'export default ' + JSON.stringify(tokens, null, 2) + ';\n',
    ...Object.fromEntries(['kit.css', 'engines.mjs', 'recipes.mjs'].map((file) =>
      [file, readFileSync(path.join(styles, '_shared', file), 'utf8')])),
    'theme.css': readFileSync(path.join(styles, pack.id, 'theme.css'), 'utf8'),
    'entry.css': '@import "./tokens.css";\n@import "./kit.css";\n@import "./theme.css";\n',
    'pack.json': json(pack),
  };
  const files = Object.fromEntries(Object.entries(kit).map(([file, body]) => ['game/style-pack/' + file, body]));
  const assets = pack.assets.map((asset) => {
    const relative = path.posix.join(assetPath, asset.path);
    const bytes = readFileSync(path.join(styles, '_pinned', asset.sha256));
    if (createHash('sha256').update(bytes).digest('hex') !== asset.sha256) {
      throw new Error('Pinned asset failed its digest check: ' + relative);
    }
    files['game/assets/' + relative] = bytes;
    return { path: relative, kind: asset.kind, source: { kind: 'reuse', author: asset.author,
      license: asset.license, url: asset.sourceUrl, downloadUrl: asset.url, sha256: asset.sha256 } };
  });
  return { files, assets };
}
