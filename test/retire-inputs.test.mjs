import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { simulate } from '../site/retire.js';
import {
  activeMix,
  clampField,
  CORE,
  defaults,
  newRow,
  problems,
  rateTone,
  restore,
  rowProblem,
  setMix,
  toEngine,
  withdrawalRate,
  RATE,
  setWithdrawalRate,
} from '../site/retire-inputs.js';

const data = JSON.parse(
  readFileSync(new URL('../site/data/shiller.json', import.meta.url), 'utf8'),
);

test('defaults match the spec and run through the engine', () => {
  const v = defaults();
  assert.deepEqual(
    [
      v.balance,
      v.spending,
      v.retireAge,
      v.stocks,
      v.bonds,
      v.cash,
      v.sex,
      v.endAge,
      v.taxRate,
      v.fee,
    ],
    [1000000, 30000, 55, 60, 40, 0, 'F', 100, 15, 0.1],
  );
  assert.equal(activeMix(v), 'balanced');
  const r = simulate(toEngine(v), data);
  assert.ok(r.successRate > 0 && r.successRate < 1);
});

test('withdrawal rate tones', () => {
  assert.equal(withdrawalRate({ ...defaults(), taxRate: 0 }), 3);
  assert.equal(rateTone(3.5), 'good');
  assert.equal(rateTone(3.6), 'warn');
  assert.equal(rateTone(5), 'warn');
  assert.equal(rateTone(5.1), 'bad');
  assert.equal(rateTone(withdrawalRate({ balance: 0, spending: 1 })), 'none');
});

test('the mix always adds up to 100', () => {
  const v = setMix(defaults(), { stocks: 80, cash: 40 });
  assert.deepEqual([v.stocks, v.bonds, v.cash], [80, 0, 20]);
  assert.equal(setMix(defaults(), { stocks: 100 }).bonds, 0);
});

test('typed values are clamped, junk becomes the default', () => {
  assert.equal(clampField(CORE[2], 200), 80);
  assert.equal(clampField(CORE[2], -3), 30);
  assert.equal(clampField(CORE[2], 'abc'), 55);
});

test('rows: bad ages give a hint and are left out, never a crash', () => {
  const v = defaults();
  const bad = { ...newRow('income'), fromAge: 70, toAge: 65 };
  const ok = { ...newRow('expense'), fromAge: 60, toAge: null, inflation: false };
  v.extras = [bad, ok];
  assert.match(rowProblem(bad, v), /after the start age/);
  assert.equal(problems(v).length, 1);
  const engine = toEngine(v);
  assert.deepEqual(engine.extras, [
    { amount: -10000, fromAge: 60, toAge: 100, inflationAdjusted: false },
  ]);
  assert.doesNotThrow(() => simulate(engine, data));
});

test('plan to age before retirement age is a problem, not a crash', () => {
  const v = { ...defaults(), endAge: 50 };
  assert.equal(toEngine(v), null);
  assert.equal(problems(v)[0].field, 'endAge');
});

test('flex is only passed when a cut is set', () => {
  assert.equal(toEngine(defaults()).flex, null);
  assert.deepEqual(toEngine({ ...defaults(), flexCut: 10 }).flex, { threshold: 80, cut: 10 });
});

test('restore keeps what is valid and defaults the rest', () => {
  const v = restore({
    balance: 99999999,
    sex: 'X',
    stocks: 70,
    cash: 50,
    extras: [{ type: 'expense', amount: 5 }, null],
  });
  assert.equal(v.balance, 10000000);
  assert.equal(v.sex, 'F');
  assert.deepEqual([v.stocks, v.bonds, v.cash], [70, 0, 30]);
  assert.equal(v.extras.length, 2);
  assert.deepEqual(restore('junk'), defaults());
});

test('a stored mix value that is not a number falls back to the default', () => {
  const mix = (raw) => {
    const v = restore(raw);
    return [v.stocks, v.bonds, v.cash];
  };
  for (const bad of ['abc', '', null, NaN, {}]) {
    assert.deepEqual(mix({ stocks: bad }), [60, 40, 0], `stocks ${String(bad)}`);
    assert.deepEqual(mix({ cash: bad }), [60, 40, 0], `cash ${String(bad)}`);
  }
  assert.deepEqual(mix({ stocks: 'abc', cash: 10 }), [60, 30, 10]);
  assert.deepEqual(mix({ stocks: 70, cash: 'abc' }), [70, 30, 0]);
});

test('the default withdrawal rate is that of the default plan, and the rate sets spending', () => {
  assert.equal(RATE.default, withdrawalRate(defaults()));
  assert.equal(RATE.default.toFixed(2), '3.53');
  assert.equal(setWithdrawalRate(defaults(), RATE.default).spending, 30000);
  const untaxed = { ...defaults(), taxRate: 0 };
  assert.equal(setWithdrawalRate(untaxed, 5).spending, 50000);
  assert.equal(setWithdrawalRate({ ...untaxed, balance: 1234567 }, 3.3).spending, 40741);
  // Spending keeps its own range, and with no savings there is nothing to take a share of.
  assert.equal(setWithdrawalRate({ ...untaxed, balance: 10000000 }, 10).spending, 500000);
  assert.equal(setWithdrawalRate({ ...untaxed, balance: 0 }, 5).spending, 30000);
});

test('the withdrawal rate includes the tax taken on the spending', () => {
  const v = { ...defaults(), balance: 5040000, spending: 275000, taxRate: 15 };
  assert.equal(Math.round(withdrawalRate(v) * 10) / 10, 6.4);
  assert.equal(setWithdrawalRate({ ...v, taxRate: 20 }, 5).spending, 201600);
  // The slider and the readout agree, with or without tax.
  for (const taxRate of [0, 15, 60]) {
    const w = setWithdrawalRate({ ...v, taxRate }, 4);
    assert.ok(Math.abs(withdrawalRate(w) - 4) < 0.01);
  }
});
