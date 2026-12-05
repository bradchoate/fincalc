import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LOAN_FIELDS, invalidFields, loanDefaults, loanProblem } from '../site/loan-vs-sell.js';

test('defaults cover every field and are valid', () => {
  const v = loanDefaults();
  assert.equal(Object.keys(v).length, LOAN_FIELDS.length);
  assert.deepEqual(invalidFields(v), {});
  assert.equal(loanProblem(v), null);
});

test('out-of-range and blank values are flagged', () => {
  const v = { ...loanDefaults(), taxRate: 120, years: 2.5, cashNeeded: NaN, repayment: 'x' };
  assert.deepEqual(Object.keys(invalidFields(v)).sort(), [
    'cashNeeded',
    'repayment',
    'taxRate',
    'years',
  ]);
});

test('cost basis above the stock value is flagged', () => {
  assert.ok(invalidFields({ ...loanDefaults(), costBasis: 600000 }).costBasis);
});

test('cash beyond the loan-to-value limit warns', () => {
  assert.match(loanProblem({ ...loanDefaults(), cashNeeded: 300000 }), /would not lend/);
});
