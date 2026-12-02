import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compoundDefaults, simulateCompound } from '../site/compound.js';
import { compoundChartHtml } from '../site/compound-chart.js';
import { balanceAt, milestones } from '../site/compound-play.js';

const rows = (balances, start = 1000, put = 0) =>
  balances.map((balance, i) => ({
    year: i + 1,
    contributions: put,
    totalContributed: start + put * (i + 1),
    totalInterest: balance - (start + put * (i + 1)),
    balance,
  }));

test('doubling and round numbers land on the first year they are reached', () => {
  const m = milestones(rows([1500, 2000, 50000, 120000, 1.2e6], 1000));
  assert.deepEqual(
    m.map((x) => [x.year, x.kind]),
    [
      [2, 'double'],
      [3, 'cross'],
      [4, 'round'],
      [5, 'round'],
    ],
  );
  assert.match(m.find((x) => x.year === 4).text, /\$100K/);
  assert.match(m.find((x) => x.kind === 'round' && x.year === 5).text, /\$1M/);
});

test('no doubling without a starting balance, and no round number below the start', () => {
  const m = milestones(rows([1, 2, 3], 0, 1));
  assert.ok(!m.some((x) => x.kind === 'double'));
  const big = milestones(rows([2.5e5, 2.6e5], 2e5));
  assert.ok(!big.some((x) => /\$100K/.test(x.text)));
});

test('balanceAt runs from the start balance to the final balance', () => {
  const r = rows([2000, 4000], 1000);
  assert.equal(balanceAt(r, 0), 1000);
  assert.equal(balanceAt(r, 0.5), 1500);
  assert.equal(balanceAt(r, 1.5), 3000);
  assert.equal(balanceAt(r, 99), 4000);
});

test('the chart has Play controls, milestone markers and a text list', () => {
  const years = simulateCompound(compoundDefaults()).years;
  const html = compoundChartHtml(years, String);
  assert.match(html, /cc-play-btn/);
  assert.match(html, /clip-path="url\(#cc-reveal\)"/);
  const marks = milestones(years);
  assert.ok(marks.length > 0);
  for (const m of marks) assert.match(html, new RegExp(`<li data-year="${m.year}">`));
  const years2 = new Set(marks.map((m) => m.year));
  assert.equal((html.match(/class="cc-ms"/g) ?? []).length, years2.size);
  assert.match(html, /cc-skip-btn" disabled/);
  assert.match(html, /<ol class="cc-ms-list">/);
  [...years2].forEach((_, i) =>
    assert.match(html, new RegExp(`font-weight="700">${i + 1}</text>`)),
  );
  assert.match(html, /2\u00d7 your starting balance/);
});

test('the app skips the animation for prefers-reduced-motion', () => {
  const app = readFileSync(new URL('../site/compound-app.js', import.meta.url), 'utf8');
  assert.match(app, /prefers-reduced-motion: reduce/);
});

test('playback quiets the live regions and announces only start, pause and finish', () => {
  const app = readFileSync(new URL('../site/compound-app.js', import.meta.url), 'utf8');
  assert.match(app, /setAttribute\('aria-live', on \? 'off' : 'polite'\)/);
  assert.match(app, /say\('Playing\.'\)/);
  assert.match(app, /say\(`Paused at/);
  assert.match(app, /Finished\. Future value/);
  assert.match(app, /playBtn\.textContent = 'Pause'/);
  assert.match(app, /stopPlay\(\);\n\s+hero\.innerHTML = ''/);
});
