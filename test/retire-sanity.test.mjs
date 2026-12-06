// The sanity checks the retirement calculator was validated against, on the real market history.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { simulate } from '../site/retire.js';

const data = JSON.parse(readFileSync(new URL('../site/data/shiller.json', import.meta.url)));
const plan = {
  balance: 1_000_000,
  spending: 40_000,
  retireAge: 65,
  endAge: 95,
  stocks: 60,
  bonds: 40,
  cash: 0,
};

test('spending nothing never runs out, even all in cash', () => {
  for (const mix of [{}, { stocks: 0, bonds: 0, cash: 100 }, { stocks: 100, bonds: 0 }]) {
    const r = simulate({ ...plan, ...mix, spending: 0, taxRate: 20, fee: 2 }, data);
    assert.equal(r.successRate, 1);
  }
});

test('spending more than the savings is broke in the first year of every cycle', () => {
  const r = simulate({ ...plan, spending: 1_000_001 }, data, { perCycle: true });
  assert.equal(r.successRate, 0);
  assert.ok(r.perCycle.every((c) => c.failedAge === plan.retireAge));
  assert.equal(r.years[0].real.broke, r.cycles);
});

test('through high inflation, all cash fails more often than 60/40', () => {
  // Retirements that began in the decade running into the 1970s inflation.
  const failures = (mix) =>
    simulate({ ...plan, ...mix }, data, { perCycle: true }).perCycle.filter(
      (c) => c.startYear >= 1965 && c.startYear <= 1975 && c.failed,
    ).length;
  const cash = failures({ stocks: 0, bonds: 0, cash: 100 });
  const balanced = failures({});
  assert.ok(cash > balanced, `cash ${cash}, 60/40 ${balanced}`);
});

test('a $100,000 need at 20% tax withdraws $125,000', () => {
  const r = simulate({ ...plan, balance: 2_000_000, spending: 100_000, taxRate: 20 }, data, {
    perCycle: true,
  });
  assert.equal(r.perCycle[0].rows[0].withdrawal, 125_000);
});
