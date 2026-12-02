import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  compareStartingLater,
  compoundDefaults,
  simulateCompound,
  withTerm,
} from '../site/compound.js';
import { compareChartHtml } from '../site/compound-chart.js';

const v = { ...compoundDefaults(), start: 10000, monthly: 500, rate: 7, years: 30, months: 0 };

test('The wait is adjustable and the gap is the difference of the two balances shown', () => {
  for (const n of [1, 5, 10]) {
    const c = compareStartingLater(v, n);
    assert.equal(c.waitYears, n);
    assert.equal(c.scaled, false);
    assert.equal(c.gap, c.now.futureValue - c.later.futureValue);
    const later = simulateCompound(withTerm(v, 360 - n * 12));
    assert.equal(c.later.futureValue, later.futureValue);
    assert.equal(c.nowLine.at(-1).balance, c.now.futureValue);
    assert.ok(Math.abs(c.laterLine.at(-1).balance - c.later.futureValue) < 1e-6);
  }
  assert.ok(compareStartingLater(v, 10).gap > compareStartingLater(v, 5).gap);
  assert.ok(compareStartingLater(v, 5).gap > compareStartingLater(v, 1).gap);
});

test('Short terms scale the wait down instead of hiding the comparison', () => {
  const c = compareStartingLater({ ...v, years: 4 }, 10);
  assert.equal(c.scaled, true);
  assert.equal(c.waitYears, 2);
  assert.ok(c.gap > 0);
  assert.equal(compareStartingLater({ ...v, years: 0, months: 6 }, 1).waitMonths, 3);
  assert.equal(compareStartingLater({ ...v, years: 0, months: 1 }), null);
  assert.equal(compareStartingLater({ ...v, years: 5 }, 5).scaled, true);
  assert.equal(compareStartingLater({ ...v, years: 6 }, 5).scaled, false);
});

test("Today's dollars: the lines end at the figures shown", () => {
  const c = compareStartingLater({ ...v, basis: 'today', inflation: 3 }, 5);
  assert.ok(Math.abs(c.nowLine.at(-1).balance - c.now.futureValue) < 1e-6);
  assert.ok(Math.abs(c.laterLine.at(-1).balance - c.later.futureValue) < 1e-6);
  assert.equal(c.gap, c.now.futureValue - c.later.futureValue);
});

test('The chart draws two lines with a reveal rectangle for the race', () => {
  const html = compareChartHtml(compareStartingLater(v, 10), (n) => `$${Math.round(n)}`);
  assert.equal((html.match(/<path /g) || []).length, 2);
  assert.ok(html.includes('class="cc-cmp-reveal"'));
  assert.ok(html.includes('Start now'));
});

test('The page shows a picker, the headline, and Play drives the race', () => {
  const app = readFileSync(new URL('../site/compound-app.js', import.meta.url), 'utf8');
  assert.ok(app.includes('data-wait='));
  assert.ok(app.includes('Waiting ${waitText} costs you ${money(c.gap)}'));
  assert.ok(app.includes("raceRect?.setAttribute('width'"));
});
