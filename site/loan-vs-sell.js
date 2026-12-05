// Inputs for the stock-backed loan vs. selling shares calculator: field definitions, defaults and checks.
export { groupAmount, parseAmount } from './mortgage.js';

export const REPAYMENTS = [
  { value: 'interest-only', label: 'Interest-only' },
  { value: 'amortizing', label: 'Amortizing' },
];

export const LOAN_FIELDS = [
  {
    id: 'cashNeeded',
    label: 'Cash you need ($)',
    value: 100000,
    min: 1,
    money: true,
    hint: 'The after-tax cash you want in hand, for a down payment, a tax bill or a big purchase.',
  },
  {
    id: 'positionValue',
    label: 'Current value of your stock ($)',
    value: 500000,
    min: 1,
    money: true,
  },
  {
    id: 'costBasis',
    label: 'Cost basis ($)',
    value: 150000,
    min: 0,
    money: true,
    hint: 'What you paid for the shares in total. Selling shares is taxed on the gain above this.',
  },
  {
    id: 'stockReturn',
    label: 'Expected stock return (% a year)',
    value: 7,
    min: -50,
    max: 100,
    hint: 'Applies to every share you keep, whichever path you pick.',
  },
  {
    id: 'taxRate',
    label: 'Capital gains tax rate (%)',
    value: 20,
    min: 0,
    max: 99,
  },
  {
    id: 'loanRate',
    label: 'Loan interest rate (% a year)',
    value: 7,
    min: 0,
    max: 50,
  },
  {
    id: 'ltv',
    label: 'Loan-to-value limit (%)',
    value: 50,
    min: 1,
    max: 95,
    hint: 'The most the lender will lend, as a share of the stock value. Going over it triggers a margin call.',
  },
  {
    id: 'years',
    label: 'Time horizon (years)',
    value: 5,
    min: 1,
    max: 50,
    integer: true,
  },
  {
    id: 'repayment',
    label: 'Loan repayment',
    hint: 'Interest-only pays the balance back at the end of the term. Amortizing pays it down over the term.',
    value: REPAYMENTS[0].value,
    type: 'select',
    options: REPAYMENTS,
  },
];

export const loanDefaults = () => Object.fromEntries(LOAN_FIELDS.map((f) => [f.id, f.value]));

// What is wrong with a value, as a short message, or null when it is fine.
export function fieldProblem(f, n) {
  if (f.type === 'select') return f.options.some((o) => o.value === n) ? null : 'Choose an option.';
  if (!Number.isFinite(n)) return 'Enter a number.';
  if (n < f.min) return `Must be at least ${f.min}.`;
  if (f.max !== undefined && n > f.max) return `Must be at most ${f.max}.`;
  if (f.integer && !Number.isInteger(n)) return 'Use a whole number.';
  return null;
}

// Problems keyed by field id, including checks that span fields.
export function invalidFields(v) {
  const bad = {};
  for (const f of LOAN_FIELDS) {
    const p = fieldProblem(f, v[f.id]);
    if (p) bad[f.id] = p;
  }
  if (!bad.costBasis && !bad.positionValue && v.costBasis > v.positionValue)
    bad.costBasis = 'Cost basis cannot be more than the stock value.';
  return bad;
}

// A warning (not an error) when the loan could not cover the cash needed.
export function loanProblem(v) {
  if (Object.keys(invalidFields(v)).length) return null;
  const limit = (v.positionValue * v.ltv) / 100;
  return v.cashNeeded > limit
    ? 'The lender would not lend this much against the stock. Lower the cash needed or raise the loan-to-value limit.'
    : null;
}
