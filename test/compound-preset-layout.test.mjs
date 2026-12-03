// The compound example and habit chips are two-line cards in an even grid that drops to one column on a phone.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { COMPOUND_PRESETS, HABIT_PRESETS } from '../site/compound.js';

const css = readFileSync(new URL('../site/styles.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../site/compound.html', import.meta.url), 'utf8');

test('examples sit two across and habits three across, in equal columns', () => {
  assert.match(
    css,
    /#compound-presets,\s*#compound-habits\s*\{[^}]*display:\s*grid;[^}]*repeat\(2,\s*minmax\(0,\s*1fr\)\)/,
  );
  assert.match(
    css,
    /#compound-habits\s*\{\s*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/,
  );
  assert.match(html, /class="m-presets m-habits"\s+id="compound-habits"/);
});

test('on a phone every chip is a full-width row of at least 2.75rem', () => {
  const phone = css.match(/@media \(max-width: 30rem\) \{\s*#compound-presets,[\s\S]*?\n\}\n/);
  assert.ok(phone, 'phone rules for the chips exist');
  assert.match(phone[0], /grid-template-columns:\s*1fr/);
  assert.match(phone[0], /min-height:\s*2\.75rem/);
});

test('every preset has a short name, a detail line and the full label for screen readers', () => {
  for (const p of [...COMPOUND_PRESETS, ...HABIT_PRESETS]) {
    assert.ok(p.name && p.name.length <= 24, `${p.id} has a short name`);
    assert.equal(typeof p.detail, 'string', `${p.id} has a detail`);
    assert.ok(p.label.startsWith(p.name), `${p.id} label starts with its name`);
  }
  assert.equal(COMPOUND_PRESETS.find((p) => p.id === 'stopearly').name, 'Save, then let it grow');
});

test('above a phone the habit chips use tighter side padding so "$100 a month" stays on one line', () => {
  assert.match(
    css,
    /@media \(min-width: 30\.0625rem\) \{[^}]*#compound-habits button \{\s*padding-inline:\s*0\.5rem/,
  );
});
