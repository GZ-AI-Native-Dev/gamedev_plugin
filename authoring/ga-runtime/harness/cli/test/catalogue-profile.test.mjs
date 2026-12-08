import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { catalogueProblems } from '../lib/art.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const manifest = {
  id: 'print-shop', title: 'Linotype', entry: 'game/index.html', version: '1',
  genre: 'Puzzle', knowledgeGoal: 'Compose a page in movable type',
  catalogue: {
    setting: 'print-shop', era: '19th-century', coreVerb: 'typeset',
    layout: 'overhead-bench', paletteFamily: 'ink-and-ivory',
  },
};
const peer = {
  id: 'orchard', title: 'Harvest',
  catalogue: {
    setting: 'orchard', era: 'contemporary', coreVerb: 'prune',
    layout: 'side-view', paletteFamily: 'warm-earth',
  },
};

function compareStyles(style, peerStyle) {
  return catalogueProblems(root, {
    ...manifest,
    look: { style, stylisation: 'matte', palette: 'slate', camera: 'overhead', conceit: 'type' },
  }, [{
    name: peer.id,
    manifest: {
      ...peer,
      look: { style: peerStyle, stylisation: 'faceted', palette: 'gold', camera: 'profile', conceit: 'fruit' },
    },
  }]);
}

test('catalogue rejects shared project style keys after runtime normalization', () => {
  const duplicate = ['look.style "cut-paper-diorama" is already used by catalogue entry orchard'];
  assert.deepEqual(compareStyles('cut-paper-diorama', 'cut-paper-diorama'), duplicate);
  assert.deepEqual(compareStyles(' ＣＵＴ－ＰＡＰＥＲ－ＤＩＯＲＡＭＡ ', 'cut-paper-diorama'), duplicate);
  assert.deepEqual(compareStyles('cut-paper-diorama', ' ＣＵＴ－ＰＡＰＥＲ－ＤＩＯＲＡＭＡ '), duplicate);
  assert.deepEqual(compareStyles(' Paper-Cut ', 'paper-cut'), [
    'look.style "paper-cut" is already used by catalogue entry orchard',
  ]);
});

test('catalogue allows distinct style keys and skips missing or blank keys', () => {
  assert.deepEqual(compareStyles('cut-paper-diorama', 'cut-paper-theatre'), []);
  assert.deepEqual(compareStyles('cut-paper-diorama', 'paper-cut'), []);
  assert.deepEqual(compareStyles(undefined, undefined), []);
  assert.deepEqual(compareStyles(' ', '\u3000'), []);
});

const profileCases = [
  { name: 'canonical IDs', manifest, valid: true },
  { name: 'profile omitted', manifest: { ...manifest, catalogue: undefined }, valid: false, baseOptional: true },
  { name: 'null profile', manifest: { ...manifest, catalogue: null }, valid: false },
  { name: 'array profile', manifest: { ...manifest, catalogue: Object.values(manifest.catalogue) }, valid: false },
  ...Object.keys(manifest.catalogue).flatMap((key) => [
    ...[' ＰＲＩＮＴ－ＳＨＯＰ ', 'print-ſhop', 'Oﬃce', '\ufeffoffice', 'nonevent'].map((value) => ({
      name: `${key} accepts ${JSON.stringify(value)}`,
      manifest: { ...manifest, catalogue: { ...manifest.catalogue, [key]: value } },
      valid: true,
    })),
    ...[undefined, 4, null, '', ' ', 'print shop', 'print--shop', '-print', 'print-',
      'café', '\u0085office', 'ＵＮＫＮＯＷＮ－shop', 'other', 'unset', 'none', 'default',
      'placeholder', 'sample', 'tbd'].map((value) => ({
      name: `${key} rejects ${String(value)}`,
      manifest: { ...manifest, catalogue: { ...manifest.catalogue, [key]: value } },
      valid: false,
    })),
  ]),
];

test('catalogue gate checks all five profile keys after normalization', () => {
  for (const { name, manifest, valid } of profileCases) {
    assert.equal(catalogueProblems(root, manifest).length === 0, valid, name);
  }
});

const python = spawnSync('python3', ['-B', '-c', 'import jsonschema']);

test('manifest schema with the catalogue format agrees with the gate', {
  skip: python.status !== 0 && 'requires the .py client jsonschema',
}, () => {
  const schema = JSON.parse(readFileSync(new URL('../../kits/schemas/ga.schema.json', import.meta.url), 'utf8'));
  const normalized = Object.fromEntries(profileCases.flatMap(({ manifest }) =>
    Object.values(manifest.catalogue ?? {})
      .filter((value) => typeof value === 'string')
      .map((value) => [value, value.normalize('NFKC').trim().toLowerCase()])));

  const result = spawnSync('python3', ['-B', '-c', `
import json
import sys
from jsonschema import Draft202012Validator, FormatChecker

data = json.load(sys.stdin)
schema = data["schema"]
Draft202012Validator.check_schema(schema)
canonical = Draft202012Validator(schema["$defs"]["canonicalCatalogueId"])
checker = FormatChecker()

@checker.checks("ga-catalogue-id")
def is_catalogue_id(value):
    return not isinstance(value, str) or canonical.is_valid(data["normalized"][value])

validator = Draft202012Validator(schema, format_checker=checker)
catalogue = validator.evolve(schema={"$ref": "#/$defs/catalogueManifest"})
mutant = Draft202012Validator({
    **schema, "properties": {key: value for key, value in schema["properties"].items() if key != "catalogue"}
}, format_checker=checker)
print(json.dumps([[validator.is_valid(case["manifest"]),
                   catalogue.is_valid(case["manifest"]),
                   mutant.is_valid(case["manifest"])] for case in data["cases"]]))
`], { input: JSON.stringify({ schema, normalized, cases: profileCases }), encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const outcomes = JSON.parse(result.stdout);
  for (const [index, { name, valid, baseOptional }] of profileCases.entries()) {
    assert.deepEqual(outcomes[index], [valid || Boolean(baseOptional), valid, true], name);
  }
});
