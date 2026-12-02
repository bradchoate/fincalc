import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compoundDefaults, simulateCompound } from '../site/compound.js';
import { compoundChartHtml } from '../site/compound-chart.js';
import { spinPaths, spinSummary, spinSummaryHtml, SPIN_PATHS } from '../site/compound-spin.js';

const v = { ...compoundDefaults(), volatility: 15 };
const money = (n) => `$${Math.round(n)}`;

test('no volatility means nothing to spin', () => {
  assert.equal(spinPaths({ ...v, volatility: 0 }), null);
});

test('a spin draws about 50 paths from the start balance through every year', () => {
  const paths = spinPaths(v);
  const plain = simulateCompound(v);
  assert.equal(paths.length, SPIN_PATHS);
  for (const p of paths) assert.equal(p.length, plain.years.length + 1);
});

test('each spin differs, and the median lands near the smooth projection', () => {
  const a = spinPaths(v, 400);
  const b = spinPaths(v, 400);
  assert.notDeepEqual(a[0], b[0]);
  const s = spinSummary(a);
  const plain = simulateCompound(v).futureValue;
  assert.ok(s.low < s.mid && s.mid < s.high);
  assert.ok(s.mid > plain * 0.6 && s.mid < plain * 1.2, `${s.mid} vs ${plain}`);
});

test('the share of paths hitting the target is counted, and only with a target', () => {
  const paths = [
    [0, 5],
    [0, 10],
    [0, 20],
    [0, 30],
  ];
  assert.equal(spinSummary(paths).hitShare, null);
  const s = spinSummary(paths, 15);
  assert.equal(s.hitShare, 0.5);
  assert.match(spinSummaryHtml(s, money, '10 years', 15), /2 of 4 spins \(50%\) reached your goal/);
  assert.doesNotMatch(spinSummaryHtml(spinSummary(paths), money, '10 years'), /goal/);
});

test('the summary says it in plain language', () => {
  const html = spinSummaryHtml(spinSummary(spinPaths(v)), money, '10 years');
  assert.match(html, /typical one ends near/);
  assert.match(html, /1 in 10 do worse/);
  assert.match(html, /1 in 10 do better/);
});

test('the chart draws the paths faintly, and the button names the next spin', () => {
  const rows = simulateCompound(v).years;
  const plain = compoundChartHtml(rows, money);
  assert.match(plain, /Spin the market/);
  assert.doesNotMatch(plain, /cc-spin-line/);
  const html = compoundChartHtml(rows, money, null, null, null, null, null, null, spinPaths(v, 5));
  assert.equal(html.match(/cc-spin-line/g).length, 5);
  assert.match(html, /Spin again/);
});

test('the Spin button is outside the Play group that reduced motion hides, and motion is CSS-only', () => {
  const css = readFileSync(new URL('../site/styles.css', import.meta.url), 'utf8');
  assert.match(css, /prefers-reduced-motion: reduce\)\s*\{\s*\.cc-spin-anim \.cc-spin-line/);
  const html = compoundChartHtml(simulateCompound(v).years, money);
  assert.match(html, /<\/div><div class="cc-spin-row[^"]*"><button[^>]*cc-spin-btn/);
});
