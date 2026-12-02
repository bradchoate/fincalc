import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compoundDefaults,
  crossoverNote,
  inTodaysDollars,
  simulateCompound,
  contributionMonths,
  yearlyCrossover,
} from '../site/compound.js';
import { compoundChartHtml } from '../site/compound-chart.js';

const run = (over = {}) => {
  const v = { ...compoundDefaults(), ...over };
  const nominal = simulateCompound(v);
  return { v, r: v.basis === 'today' ? inTodaysDollars(nominal, v.inflation) : nominal };
};

test('defaults: yearly crossover is year 10 and total crossover year 18', () => {
  const { v, r } = run();
  assert.equal(yearlyCrossover(r.years, contributionMonths(v)), 10);
  assert.deepEqual(crossoverNote(v, r), [
    'In year 10, your money starts earning more than you add.',
    'Total interest passes total contributed in year 18.',
  ]);
});

test('term too short: says how many more years it would take', () => {
  const { v, r } = run({ years: 8 });
  const [a, b] = crossoverNote(v, r);
  assert.equal(a, "Not within 8 years: your money isn't yet earning more than you add.");
  assert.equal(b, 'It would take 2 years more (year 10).');
});

test('contributions stopping first never produce a false yearly crossover', () => {
  const { v, r } = run({ years: 30, contributeYears: 5, rate: 4 });
  const lines = crossoverNote(v, r);
  assert.equal(yearlyCrossover(r.years, contributionMonths(v)), null);
  assert.match(
    lines[0],
    /^Interest never passes what you add before contributions stop after year 5\.$/,
  );
});

test('no contributions: no callout', () => {
  const { v, r } = run({ monthly: 0, annual: 0, start: 10000 });
  assert.deepEqual(crossoverNote(v, r), []);
});

test('never within 100 years', () => {
  const { v, r } = run({ rate: 0, years: 10 });
  assert.deepEqual(crossoverNote(v, r), [
    "With these inputs, interest doesn't pass what you add in any year.",
  ]);
});

test('a large starting balance crosses over in year 1', () => {
  const { v, r } = run({ start: 5000000, monthly: 100 });
  assert.equal(crossoverNote(v, r)[0], 'From year 1, your money earns more than you add.');
});

test('chart marks both the yearly and the total crossover and names them in the description', () => {
  const { v, r } = run();
  const html = compoundChartHtml(r.years, String, null, null, null, 10);
  assert.match(html, /Yearly: year 10/);
  assert.match(html, /In total: year 18/);
  assert.match(html, /cc-year-line/);
  assert.match(html, /passes that year's contributions in year 10/);
  assert.match(html, /passes what you put in during year 18/);
});
