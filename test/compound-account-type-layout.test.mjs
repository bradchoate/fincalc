// A field label must not shrink below its longest word, or "Account type" breaks as "Accoun / t type".
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css = readFileSync(new URL('../site/styles.css', import.meta.url), 'utf8');

test('the field label keeps its min-content width beside a wide select', () => {
  const rule = css.match(/\.m-inputs \.field > span,\s*\.input-list \.field > span\s*\{([^}]*)\}/);
  assert.ok(rule, 'rule for the field label exists');
  assert.match(rule[1], /min-width:\s*min-content/);
  assert.doesNotMatch(rule[1], /min-width:\s*0/);
});
