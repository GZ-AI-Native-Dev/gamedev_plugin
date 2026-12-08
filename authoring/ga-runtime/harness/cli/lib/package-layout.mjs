import { lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import path from 'node:path';

const layout = JSON.parse(readFileSync(new URL('../../kits/schemas/package-layout.json', import.meta.url)));
const body = layout.bodyPatterns.map((pattern) => new RegExp(pattern));
const reserved = layout.processPatterns.map((pattern) => new RegExp(pattern));
const projectStyle = Object.entries(layout.projectStylePaths).map(([key, pattern]) => [key, new RegExp(pattern)]);

export function isPackageBodyPath(relative, manifest = {}) {
  if (reserved.some((pattern) => pattern.test(relative))) return false;
  return body.some((pattern) => pattern.test(relative)) || (manifest.style?.source === 'project' &&
    projectStyle.some(([key, pattern]) => manifest.style[key] === relative && pattern.test(relative)));
}

export function packageLayoutProblems(root, manifest) {
  const problems = [];
  function visit(dir, prefix = '') {
    for (const item of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (!prefix && item.name === '.git' && item.isDirectory()) continue;
      const relative = prefix + item.name;
      if (item.isDirectory()) visit(path.join(dir, item.name), relative + '/');
      else if (!item.isFile() || !isPackageBodyPath(relative, manifest)) problems.push(relative);
    }
  }
  visit(root);
  return problems;
}

export function externalEvidenceDirectory(packageRoot, directory) {
  const pkg = realpathSync(packageRoot);
  let resolved = path.resolve(directory);
  const missing = [];
  while (!lstatSync(resolved, { throwIfNoEntry: false })) {
    missing.unshift(path.basename(resolved));
    resolved = path.dirname(resolved);
  }
  resolved = path.join(realpathSync(resolved), ...missing);
  const inside = (root, target) => {
    const relative = path.relative(root, target);
    return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
  };
  if (inside(pkg, resolved) || inside(resolved, pkg)) {
    throw new Error('Evidence directory and game package must be separate directories');
  }
  return resolved;
}

export function releaseEvidenceDirectory(root, id) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw new Error('Invalid game ID for release evidence');
  return path.join(root, id);
}
