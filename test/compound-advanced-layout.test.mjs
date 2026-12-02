// The Advanced summary text must not float, or it squeezes the first Advanced row to one letter per line.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css = readFileSync(new URL('../site/styles.css', import.meta.url), 'utf8');

test('the Advanced summary text is not floated', () => {
  const rule = css.match(/\.m-advanced \.m-group-summary\s*\{([^}]*)\}/);
  assert.ok(rule, 'rule for .m-advanced .m-group-summary exists');
  assert.match(rule[1], /float:\s*none/);
});
