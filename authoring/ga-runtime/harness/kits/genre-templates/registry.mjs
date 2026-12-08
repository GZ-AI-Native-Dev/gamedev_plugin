import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const templateRoot = fileURLToPath(new URL('.', import.meta.url));
export const templateSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const identifier = /^[a-zA-Z_$][\w$]*$/;
const materializerArgs = ['family', 'name', 'root', 'rules', 'config', 'theme', 'options', 'styleFiles', 'dependencies', 'repo'];
const text = (value) => typeof value === 'string' && value.trim() !== '';
const slug = (value) => typeof value === 'string' && templateSlug.test(value);
const bilingual = (value) => text(value?.en) && text(value?.['zh-CN']);
const budget = (value) => Array.isArray(value) && [5, 9].includes(value.length) &&
  value.every((limit) => Number.isFinite(limit) && limit >= 0);
export function readTemplate(id) {
  if (!slug(id)) return undefined;
  const file = path.join(templateRoot, id, 'template.json');
  const invalid = (problem) => new Error(`harness/kits/genre-templates/${id}/template.json: ${problem}`);
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw invalid(error.message);
  }

  if (manifest?.id !== id) throw invalid(`id must match its directory (${id})`);
  if (!bilingual(manifest.family)) throw invalid('family needs en and zh-CN labels');
  if (!Array.isArray(manifest.themes) || !manifest.themes.every((theme) =>
    slug(theme?.id) && bilingual(theme.title) && (theme.stylePack === null || slug(theme.stylePack)))) {
    throw invalid('themes need slug IDs, en and zh-CN titles, and stylePack slugs or null');
  }
  const themes = new Set(manifest.themes.map(({ id }) => id));
  if (themes.size !== manifest.themes.length || !themes.has(manifest.defaultTheme)) {
    throw invalid('theme IDs must be unique and include defaultTheme');
  }
  if (!Array.isArray(manifest.readme) || manifest.readme.length !== 3 ||
    !manifest.readme.every((cell) => text(cell) && !/[|\r\n]/.test(cell))) {
    throw invalid('readme needs three single-line table cells');
  }
  if (manifest.perf !== null && (!budget(manifest.perf?.laptop) || !budget(manifest.perf?.phone))) {
    throw invalid('perf needs laptop and phone arrays of 5 or 9 nonnegative limits, or null');
  }

  const entry = manifest.materializer;
  if (!text(entry?.module) || !entry.module.endsWith('.mjs') ||
    !text(entry.export) || !identifier.test(entry.export) ||
    (entry.args !== undefined && (!Array.isArray(entry.args) || !entry.args.every((arg) => materializerArgs.includes(arg))))) {
    throw invalid('materializer needs a .mjs module, export name and optional supported args');
  }
  const modulePath = path.resolve(path.dirname(file), entry.module);
  const relative = path.relative(templateRoot, modulePath);
  if (path.isAbsolute(entry.module) || relative.startsWith('..' + path.sep)) {
    throw invalid('materializer.module must be relative and stay inside genre-templates');
  }
  return { ...manifest, modulePath };
}

export function discoverTemplates() {
  return readdirSync(templateRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && slug(entry.name))
    .map(({ name }) => readTemplate(name))
    .filter(Boolean)
    .sort((a, b) => a.id.localeCompare(b.id, 'en'));
}

export function syncTemplateReadme(manifests, check) {
  const file = path.join(templateRoot, 'README.md');
  const block = /<!-- BEGIN GENRE TEMPLATES -->[\s\S]*?<!-- END GENRE TEMPLATES -->/g;
  const source = readFileSync(file, 'utf8');
  if ([...source.matchAll(block)].length !== 1) {
    throw new Error('harness/kits/genre-templates/README.md needs one GENRE TEMPLATES block');
  }
  const generated = source.replace(block, () => [
    '<!-- BEGIN GENRE TEMPLATES -->', '',
    '| Template | Default | Re-themes |', '| --- | --- | --- |',
    ...manifests.map(({ readme }) => `| ${readme.join(' | ')} |`),
    '', '<!-- END GENRE TEMPLATES -->',
  ].join('\n'));
  if (generated === source) return 'Genre template README table is current';
  if (check) throw new Error('harness/kits/genre-templates/README.md is out of date. Run node harness/kits/genre-templates/build.mjs --readme.');
  writeFileSync(file, generated);
  return 'Updated genre template README table';
}

// Local materializer CLIs run this after their module has loaded. The central
// builder imports those modules as sources, so this import is deferred.
export function runTemplateBuildCommand(family, mode) {
  const check = mode.startsWith('--check');
  return import('./build.mjs').then(({ buildTemplateDefaults }) => {
    const output = buildTemplateDefaults({ check, family });
    console.log(check ? output : path.join(output, family));
  }).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
