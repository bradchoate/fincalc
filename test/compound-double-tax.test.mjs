import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compoundDefaults as modelDefaults,
  simulateCompound,
  yearsToDouble,
  doubleTileText,
  compoundingExplainer,
  growthRates,
} from '../site/compound.js';

const base = {
  ...modelDefaults(),
  start: 10000,
  monthly: 0,
  annual: 0,
  rate: 7,
  rateBasis: 'effective',
  frequency: 'monthly',
  taxRate: 30,
};

// The year the after-tax balance first reaches 2x, read from the year rows the page shows.
const simulated = (v) => {
  const rows = simulateCompound({ ...v, years: 40, months: 0 }).years;
  const i = rows.findIndex((r) => r.balance >= 2 * v.start);
  return rows[i].year;
};

test('Taxable: stocks doubling time follows the after-tax balances, not the untaxed rate', () => {
  const v = { ...base, accountType: 'stocks' };
  const years = yearsToDouble(v);
  assert.ok(years > 12 && years < 15, String(years));
  assert.ok(Math.abs(years - simulated(v)) <= 1, `${years} vs ${simulated(v)}`);
  assert.ok(yearsToDouble({ ...v, taxRate: 0 }) < 10.3);
  assert.match(doubleTileText(v).caption, /after tax/);
});

test('Taxable: stocks explainer agrees with the doubling tile', () => {
  const v = { ...base, accountType: 'stocks', years: 30, months: 0 };
  const r = simulateCompound(v);
  const text = compoundingExplainer(v, r).find((p) => p.id === 'rule-of-72').text;
  assert.match(text, /after tax/);
  const shown = Number(text.match(/≈ (\d+) years/)[1]);
  // The Rule of 72 is an approximation of the exact time, so allow a year.
  assert.ok(Math.abs(shown - yearsToDouble(v)) <= 1, `${shown} vs ${yearsToDouble(v)}`);
});

test('Taxable: interest doubling time agrees with the simulated balance', () => {
  const v = { ...base, accountType: 'interest' };
  assert.ok(Math.abs(yearsToDouble(v) - simulated(v)) <= 1);
  const g = growthRates(v);
  const oneYear = simulateCompound({ ...v, years: 1, months: 0 }).years[0].balance;
  assert.ok(Math.abs(g.afterTax - (oneYear / v.start - 1) * 100) < 1e-6);
});

test('tax-deferred and tax-free doubling are unchanged by the tax rate', () => {
  for (const accountType of ['deferred', 'free'])
    assert.equal(
      yearsToDouble({ ...base, accountType }),
      yearsToDouble({ ...base, accountType, taxRate: 0 }),
    );
});
