import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const pages = ['index', 'compound', 'mortgage', 'rent-vs-own', 'loan-vs-sell', 'retire'];

test('every calculator page links the site icon so no favicon.ico 404 is logged', () => {
  for (const page of pages) {
    const html = readFileSync(new URL(`../site/${page}.html`, import.meta.url), 'utf8');
    assert.match(html, /<link rel="icon" href="favicon\.svg" type="image\/svg\+xml" \/>/, page);
  }
  assert.ok(existsSync(new URL('../site/favicon.svg', import.meta.url)));
});
