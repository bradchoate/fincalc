import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { simulate, BUCKETS } from '../site/retire.js';

const data = JSON.parse(readFileSync(new URL('../site/data/shiller.json', import.meta.url)));
const base = {
  balance: 1_000_000,
  spending: 40_000,
  retireAge: 65,
  endAge: 95,
  stocks: 60,
  bonds: 40,
  cash: 0,
};
// A flat market: no returns, no inflation, every year the same.
const flat = (n, over = {}) => ({
  firstYear: 2000,
  stocks: Array(n).fill(0),
  bonds: Array(n).fill(0),
  cash: Array(n).fill(0),
  inflation: Array(n).fill(0),
  ...over,
});

test('the market history is yearly, complete and plausible', () => {
  const n = data.lastYear - data.firstYear + 1;
  assert.equal(data.firstYear, 1871);
  for (const k of ['stocks', 'bonds', 'cash', 'inflation']) {
    assert.equal(data[k].length, n);
    assert.ok(data[k].every(Number.isFinite));
  }
  assert.ok(data.lastYear >= 2025);
  // The Great Depression and 2008, as nominal total returns.
  assert.ok(data.stocks[1931 - 1871] < -0.4);
  assert.ok(data.stocks[2008 - 1871] < -0.3);
  assert.ok(data.cash.every((c) => c >= 0 && c < 0.2));
});

test('sanity check: $1M, $40k a year, 60/40, 30 years, no tax or fees', () => {
  const r = simulate(base, data);
  assert.equal(r.cycles, data.stocks.length - 30 + 1);
  assert.ok(r.successRate > 0.93 && r.successRate < 0.99, `got ${r.successRate}`);
});

test('a flat market spends the balance down evenly', () => {
  const d = flat(10);
  const r = simulate({ ...base, balance: 100, spending: 10, endAge: 75 }, d);
  assert.equal(r.cycles, 1);
  // Exactly empty after ten years is not below zero.
  assert.equal(r.successRate, 1);
  const short = simulate({ ...base, balance: 99, spending: 10, endAge: 75 }, d);
  assert.equal(short.successRate, 0);
  assert.equal(short.perCycle, undefined);
});

test('every available cycle is used, and no more', () => {
  const r = simulate({ ...base, endAge: 65 + data.stocks.length }, data);
  assert.equal(r.cycles, 1);
  assert.throws(() => simulate({ ...base, endAge: 66 + data.stocks.length }, data), RangeError);
});

test('spending grows with the actual inflation of each cycle', () => {
  const d = flat(3, { inflation: [0.1, 0.1, 0.1] });
  const r = simulate({ ...base, balance: 1000, spending: 100, endAge: 68 }, d, { perCycle: true });
  const rows = r.perCycle[0].rows;
  assert.deepEqual(
    rows.map((x) => Math.round(x.spending * 100) / 100),
    [100, 110, 121],
  );
  // Real balance is the nominal one deflated by the cumulative inflation.
  assert.ok(Math.abs(rows[2].realBalance - rows[2].balance / 1.331) < 1e-9);
});

test('taxes gross the withdrawal up', () => {
  const r = simulate({ ...base, balance: 1000, spending: 100, endAge: 66, taxRate: 20 }, flat(1), {
    perCycle: true,
  });
  const row = r.perCycle[0].rows[0];
  assert.equal(row.withdrawal, 125);
  assert.equal(row.balance, 875);
});

test('fees drag on the grown balance', () => {
  const r = simulate({ ...base, balance: 1000, spending: 0, endAge: 66, fee: 1 }, flat(1), {
    perCycle: true,
  });
  assert.ok(Math.abs(r.perCycle[0].rows[0].balance - 990) < 1e-9);
});

test('allocation is rebalanced every year', () => {
  // Stocks double in year 1; the allocation must be back to 50/50 for year 2.
  const d = flat(2, { stocks: [1, 0] });
  const r = simulate(
    { ...base, balance: 100, spending: 0, endAge: 67, stocks: 50, bonds: 50, cash: 0 },
    d,
    { perCycle: true },
  );
  assert.equal(r.perCycle[0].rows[0].balance, 150);
  const d2 = flat(2, { stocks: [1, -1] });
  const r2 = simulate(
    { ...base, balance: 100, spending: 0, endAge: 67, stocks: 50, bonds: 50, cash: 0 },
    d2,
    { perCycle: true },
  );
  assert.equal(r2.perCycle[0].rows[1].balance, 75);
});

test('extras add income or expense between two ages, indexed or fixed', () => {
  const d = flat(4, { inflation: [0.1, 0.1, 0.1, 0.1] });
  const run = (extras) =>
    simulate({ ...base, balance: 10_000, spending: 100, endAge: 69, extras }, d, {
      perCycle: true,
    }).perCycle[0].rows.map((x) => Math.round(x.spending * 100) / 100);
  // Income of 50 from age 66 up to, not including, 68.
  assert.deepEqual(run([{ amount: 50, fromAge: 66, toAge: 68 }]), [100, 55, 60.5, 133.1]);
  // The same income held at a fixed nominal 50.
  assert.deepEqual(
    run([{ amount: 50, fromAge: 66, toAge: 68, inflationAdjusted: false }]),
    [100, 60, 71, 133.1],
  );
  // An expense of 20 adds to the need.
  assert.deepEqual(run([{ amount: -20, fromAge: 65, toAge: 66 }]), [120, 110, 121, 133.1]);
});

test('income above spending is saved', () => {
  const r = simulate(
    {
      ...base,
      balance: 100,
      spending: 10,
      endAge: 66,
      extras: [{ amount: 30, fromAge: 65, toAge: 66 }],
    },
    flat(1),
    { perCycle: true },
  );
  assert.equal(r.perCycle[0].rows[0].balance, 120);
});

test('spending flexibility cuts spending while the real balance is low', () => {
  // Year 1 loses half; year 3 triples.
  const d = flat(4, { stocks: [-0.5, 0, 2, 0] });
  const r = simulate(
    {
      ...base,
      balance: 1000,
      spending: 100,
      endAge: 69,
      stocks: 100,
      bonds: 0,
      flex: { threshold: 80, cut: 50 },
    },
    d,
    { perCycle: true },
  );
  // Year 1: 900 -> 450. Years 2 and 3 start below 80% of 1000: cut. The balance
  // is 1050 after year 3, so year 4 is back to normal.
  assert.deepEqual(
    r.perCycle[0].rows.map((x) => x.spending),
    [100, 50, 50, 100],
  );
});

test('the buckets count every cycle every year', () => {
  const r = simulate(base, data);
  for (const y of r.years)
    for (const kind of ['nominal', 'real'])
      assert.equal(
        BUCKETS.reduce((n, b) => n + y[kind][b], 0),
        r.cycles,
      );
  assert.equal(r.years.length, 30);
  assert.equal(r.years[0].age, 65);
  assert.equal(r.years[29].real.broke, r.cycles - r.succeeded);
});

test('buckets split on multiples of the starting balance', () => {
  const d = flat(4, { stocks: [0, 0, 0, 0], inflation: [0, 0, 0, 0] });
  // One cycle each starting year would be needed; use four 1-year cycles.
  const grow = flat(4, { stocks: [-0.5, 0.5, 1.5, 5], bonds: [-0.5, 0.5, 1.5, 5] });
  const r = simulate(
    { ...base, balance: 100, spending: 0, endAge: 66, stocks: 50, bonds: 50, cash: 0 },
    grow,
  );
  assert.equal(r.cycles, 4);
  assert.deepEqual(r.years[0].nominal, { broke: 0, under1: 1, under2: 1, under5: 1, over5: 1 });
  assert.equal(d.stocks.length, 4);
});

test('a failed cycle stays broke and its rows say so', () => {
  const r = simulate({ ...base, balance: 100, spending: 60, endAge: 68 }, flat(3), {
    perCycle: true,
  });
  const c = r.perCycle[0];
  assert.equal(c.failed, true);
  assert.equal(c.failedAge, 66);
  assert.deepEqual(
    c.rows.map((x) => x.balance),
    [40, 0, 0],
  );
  assert.equal(r.years[2].real.broke, 1);
});

test('per-cycle rows cover every year of every cycle', () => {
  const r = simulate(base, data, { perCycle: true });
  assert.equal(r.perCycle.length, r.cycles);
  assert.equal(r.perCycle[0].startYear, 1871);
  assert.equal(r.perCycle[0].rows.length, 30);
  assert.equal(r.perCycle[0].rows[0].year, 1871);
});

test('bad inputs are refused', () => {
  assert.throws(() => simulate({ ...base, stocks: 70 }, data), RangeError);
  assert.throws(() => simulate({ ...base, balance: 0 }, data), RangeError);
  assert.throws(() => simulate({ ...base, endAge: 65 }, data), RangeError);
  assert.throws(() => simulate({ ...base, taxRate: 100 }, data), RangeError);
  assert.throws(() => simulate({ ...base, spending: NaN }, data), RangeError);
});

test('the worst case is fast enough to recalculate while a slider moves', () => {
  const long = {
    ...base,
    retireAge: 30,
    endAge: 100,
    extras: [{ amount: 1, fromAge: 30, toAge: 99 }],
  };
  simulate(long, data);
  const t = performance.now();
  for (let i = 0; i < 10; i++) simulate(long, data, { perCycle: true });
  const each = (performance.now() - t) / 10;
  assert.ok(each < 100, `${each} ms`);
});
