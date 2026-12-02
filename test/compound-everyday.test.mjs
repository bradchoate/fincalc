import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  compoundDefaults,
  everydayEarnings,
  inTodaysDollars,
  simulateCompound,
} from '../site/compound.js';

const run = (over = {}) => {
  const v = { ...compoundDefaults(), ...over };
  const nominal = simulateCompound(v);
  return { v, nominal, r: v.basis === 'today' ? inTodaysDollars(nominal, v.inflation) : nominal };
};

test('per-day, per-month and per-year match the final year in the table', () => {
  const { v, r } = run();
  const e = everydayEarnings(v, r);
  const last = r.years[r.years.length - 1];
  assert.ok(Math.abs(e.perYear - last.interest) < 1e-6);
  assert.ok(Math.abs(e.perDay * 365 - last.interest) < 1e-6);
  assert.ok(Math.abs(e.perMonth * 12 - last.interest) < 1e-6);
  assert.match(e.text, /^By year \d+, your money earns about \$[\d,]+ a day/);
});

test('figures switch with Future / Today’s dollars', () => {
  const a = run({ basis: 'future', inflation: 3 });
  const b = run({ basis: 'today', inflation: 3 });
  const ef = everydayEarnings(a.v, a.r);
  const et = everydayEarnings(b.v, b.r);
  assert.ok(et.perYear < ef.perYear);
  assert.ok(Math.abs(et.perYear - b.r.years.at(-1).interest) < 1e-6);
});

test('labels by age when one is set', () => {
  const { v, r } = run({ age: 40, years: 25 });
  assert.match(everydayEarnings(v, r).text, /^By age 65,/);
});

test('small balances read in cents; tiny or losing years show nothing', () => {
  const small = run({ start: 5000, monthly: 0, rate: 3, years: 1 });
  assert.match(everydayEarnings(small.v, small.r).text, /\d+¢ a day/);
  const tiny = run({ start: 10, monthly: 0, rate: 1, years: 1 });
  assert.equal(everydayEarnings(tiny.v, tiny.r), null);
  const losing = run({ basis: 'today', inflation: 20, rate: 1 });
  assert.equal(everydayEarnings(losing.v, losing.r), null);
});

test('large balances round the salary figure', () => {
  const { v, r } = run({ start: 1000000, monthly: 0, rate: 7, years: 20 });
  const e = everydayEarnings(v, r);
  assert.match(e.salaryText, /\$[\d,]+000-a-year/);
});

test('the page shows it in the results', () => {
  assert.match(readFileSync('site/compound-app.js', 'utf8'), /id="compound-everyday"/);
});
