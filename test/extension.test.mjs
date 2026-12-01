import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import i18n from '../i18n.js';

const DIR = path.resolve(import.meta.dirname, '..');

test('the Xcode extension: its manifest, icon, sidebar, simulator panel, skill and texts', async () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(DIR, 'manifest.json'), 'utf8'));
  assert.equal(`${manifest.publisher}.${manifest.name}`, 'ster-software.xcode');
  assert.deepEqual(manifest.panels.map((p) => p.id), ['simulator']);
  for (const file of ['icon.jsx', 'sidebar/index.jsx', 'panels/simulator/index.jsx', 'main.mjs', 'mcp.mjs', 'skills/xcode/SKILL.md']) {
    assert.ok(fs.existsSync(path.join(DIR, file)), file);
  }
  const used = new Set();
  const files = ['main.mjs', 'lib/xcode.mjs', ...fs.readdirSync(path.join(DIR, 'sidebar')).map((f) => `sidebar/${f}`),
    ...fs.readdirSync(path.join(DIR, 'panels/simulator')).map((f) => `panels/simulator/${f}`)];
  for (const file of files) {
    // t('key') and i18n.t('key'), also as either side of a choice: t(dark ? 'sim.light' : 'sim.dark').
    for (const m of fs.readFileSync(path.join(DIR, file), 'utf8').matchAll(/\bt\(([^()]*?)[,)]/g)) {
      if (m[1].includes('`')) continue; // a key made of parts (the boot phases below)
      for (const key of m[1].matchAll(/(?<!===? )'([\w.]+)'/g)) used.add(key[1]);
    }
  }
  // Keys taken from a table (GROUPS, titleKey) too.
  for (const key of ['devices', 'simulators', 'generic', 'archiveTitle', 'sim.volumeUp', 'sim.volumeDown', 'sim.sideButton']) used.add(key);
  // The boot phases the panel shows (lib/sim/sim.mjs BOOT_PHASES, and Creating while one is made), the kinds the wizard
  // lists and the states a row's spinner names.
  const { BOOT_PHASES, KINDS } = await import('../lib/sim/sim.mjs');
  for (const phase of [...BOOT_PHASES, 'Creating']) used.add(`sim.phase.${phase}`);
  for (const kind of KINDS) used.add(`wizard.category.${kind}`);
  for (const state of ['starting', 'stopping']) used.add(`sim.${state}`);
  // Every text of the manifest ("%key%") too.
  for (const ref of JSON.stringify(manifest).matchAll(/%([\w.]+)%/g)) used.add(ref[1]);
  const has = (lang, key) => key.split('.').reduce((node, part) => node?.[part], i18n[lang]) !== undefined;
  for (const key of used) for (const lang of ['nl', 'en']) assert.ok(has(lang, key), `${lang}.${key} ontbreekt in i18n.js`);
  // Both languages have the same texts.
  const keys = (node, at = '') => Object.entries(node).flatMap(([k, v]) => (typeof v === 'object' ? keys(v, `${at}${k}.`) : [`${at}${k}`])).sort();
  assert.deepEqual(keys(i18n.en), keys(i18n.nl));
});
