// The retirement calculator's shareable URL and the links to and from the compound calculator.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeCompound } from '../site/compound.js';
import { defaults, newRow } from '../site/retire-inputs.js';
import {
  VIEW_DEFAULTS,
  compoundGoalLink,
  encodePlan,
  readPlan,
  retirementLink,
  shareTitle,
} from '../site/retire-link.js';

const full = () => ({
  ...defaults(),
  balance: 1234567,
  spending: 51500,
  retireAge: 47,
  endAge: 97,
  taxRate: 12.5,
  fee: 0.35,
  flexCut: 10,
  flexThreshold: 75,
  stocks: 75,
  bonds: 15,
  cash: 10,
  sex: 'M',
  health: 'lessHealthy',
  real: false,
  extras: [
    { ...newRow('income', 'Pension'), label: 'Pension, 50% & more=yes #1', toAge: 80 },
    { ...newRow('expense'), label: '', inflation: false },
  ],
});

test('every input and view toggle survives a round trip through the query string', () => {
  const view = { view: 'histories', hideDead: true, table: true };
  const query = encodePlan(full(), view);
  const back = readPlan(`?${query}`, null);
  assert.deepEqual(back.state, full());
  assert.deepEqual(back.view, view);
});

test('a shared link wins over the plan stored in the recipient’s browser, defaults included', () => {
  const query = encodePlan(defaults(), VIEW_DEFAULTS);
  assert.notEqual(query, '');
  const back = readPlan(`?${query}`, full());
  assert.deepEqual(back.state, defaults());
  assert.deepEqual(back.view, VIEW_DEFAULTS);
});

test('with no plan in the address the stored plan is used', () => {
  for (const search of ['', '?utm_source=x']) {
    const back = readPlan(search, full());
    assert.deepEqual(back.state, full());
    assert.deepEqual(back.view, VIEW_DEFAULTS);
  }
  assert.deepEqual(readPlan('', null).state, defaults());
});

test('a prefill link changes only what it names, keeping the rest of the stored plan', () => {
  const { state } = readPlan('?balance=750000&retireAge=62', full());
  assert.deepEqual(state, { ...full(), balance: 750000, retireAge: 62 });
});

test('junk in the query is ignored or clamped', () => {
  const { state, view } = readPlan(
    '?v=1&balance=abc&retireAge=900&sex=Q&view=nope&row=junk&dollars=x',
    null,
  );
  assert.equal(state.balance, defaults().balance);
  assert.equal(state.retireAge, 80);
  assert.equal(state.sex, 'F');
  assert.equal(state.real, true);
  assert.equal(view.view, 'outcomes');
});

test('the compound calculator hands over its balance and retirement age', () => {
  const link = retirementLink({ balance: 612345.67, retireAge: 62 });
  assert.equal(link, 'retire.html?balance=612346&retireAge=62');
  const { state } = readPlan(link.slice(link.indexOf('?')), null);
  assert.equal(state.balance, 612346);
  assert.equal(state.retireAge, 62);
});

test('a retirement age the retirement page cannot take is left out', () => {
  for (const retireAge of [null, 25, 90])
    assert.equal(retirementLink({ balance: 1000, retireAge }), 'retire.html?balance=1000');
  assert.equal(retirementLink({ balance: 0, retireAge: 60 }), null);
});

test('the goal link opens the compound calculator solving for the savings, in today’s dollars', () => {
  for (const target of [1000000, 10000000]) {
    const link = compoundGoalLink(target, 'start=25000&monthly=900&basis=nominal');
    const [page, hash] = link.split('#');
    assert.equal(page, 'compound.html');
    const v = decodeCompound(hash);
    assert.equal(v.mode, 'need');
    assert.equal(v.target, target);
    assert.equal(v.basis, 'today');
    // The saver's own plan comes along.
    assert.equal(v.start, 25000);
    assert.equal(v.monthly, 900);
  }
  assert.equal(compoundGoalLink(0, ''), null);
});

test('the share title states the chance of not running out', () => {
  assert.equal(shareTitle(0.04), 'Will my money last? I have a 96% chance.');
  assert.equal(shareTitle(0), 'Will my money last? I have a 100% chance.');
  assert.equal(shareTitle(0.001), 'Will my money last? I have a >99% chance.');
  assert.equal(shareTitle(0.999), 'Will my money last? I have a <1% chance.');
});

test('a non-numeric stocks or cash value in the address is ignored', () => {
  for (const search of [
    '?stocks=abc',
    '?cash=abc',
    '?v=1&stocks=abc',
    '?v=1&cash=abc',
    '?v=1&stocks=',
  ])
    assert.deepEqual(readPlan(search, null).state, defaults(), search);
  // A prefill leaves the stored mix alone, as it does for a bad balance.
  for (const search of ['?stocks=abc', '?cash=abc'])
    assert.deepEqual(readPlan(search, full()).state, full(), search);
});
