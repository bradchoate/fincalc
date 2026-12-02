// The open help box must take its own grid row, not row 1 where the label, input and "?" button sit.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css = readFileSync(new URL('../site/styles.css', import.meta.url), 'utf8');

test('.hint-text in a grid field is placed on its own auto row', () => {
  const rule = css.match(
    /\.m-inputs \.field > \.hint-text,\s*\.input-list \.field > \.hint-text\s*\{([^}]*)\}/,
  );
  assert.ok(rule, 'rule for .field > .hint-text exists');
  assert.match(rule[1], /grid-column:\s*1 \/ -1/);
  assert.match(rule[1], /grid-row:\s*auto/);
});
