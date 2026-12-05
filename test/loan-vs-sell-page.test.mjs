import { test } from 'node:test';
import assert from 'node:assert/strict';
import { menuHtml } from '../site/menu.js';

test('the menu links the loan vs. selling shares page and marks it as the current one', () => {
  assert.match(
    menuHtml('loan-vs-sell.html'),
    /<a href="loan-vs-sell\.html" aria-current="page">Stock-backed loan vs\. selling shares<\/a>/,
  );
});
