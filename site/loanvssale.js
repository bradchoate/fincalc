// Calculation engine for the stock-backed loan vs. selling shares comparison.
// Pure functions, no DOM. Percentages are whole numbers (7 means 7%).
//
// Values: cashNeeded, positionValue, costBasis, stockReturn (per year),
// capitalGainsTaxRate, loanRate (per year), maxLtv, horizon (whole years),
// repayment ('interest-only' or 'amortizing').
//
// Modelling rules:
// - Borrow path: keeps every share and borrows cashNeeded at the start.
//   Interest-only pays the interest monthly and still owes the principal at the
//   horizon; amortizing pays level monthly payments that clear the loan by the
//   horizon. Net worth is the share value less the loan balance.
// - Sell path: sells enough shares to net cashNeeded after tax on the gain
//   part of what is sold (a loss earns no credit). It owes no payments, so it
//   invests each payment the borrow path makes, at the same return: both paths
//   spend the same cash, otherwise repaying a loan from income would look free.
// - Net worth is before any tax on gains still unrealized, on both paths.
// - A loan above maxLtv of the position, or a position too small to net the
//   cash, leaves nothing to compare: the verdict and differences are null.
// - Margin calls are not modelled.
import { amortizationByYear } from './engine.js';

const pct = (n) => n / 100;

export function saleToRaise({ cashNeeded, positionValue, costBasis, capitalGainsTaxRate }) {
  const gainShare = positionValue > 0 ? Math.max(0, 1 - costBasis / positionValue) : 0;
  const netPerDollar = 1 - gainShare * pct(capitalGainsTaxRate);
  const wanted = cashNeeded > 0 ? cashNeeded / netPerDollar : 0;
  const grossSale = Math.min(wanted, positionValue);
  const tax = grossSale * (1 - netPerDollar);
  return {
    grossSale,
    tax,
    remaining: positionValue - grossSale,
    shortfall: wanted > grossSale ? cashNeeded - (grossSale - tax) : 0,
  };
}

// Interest, principal and closing balance for each year of the loan.
function loanSchedule({ cashNeeded, loanRate, repayment }, horizon) {
  if (repayment === 'amortizing') {
    return amortizationByYear({
      mortgageBalance: cashNeeded,
      mortgageRate: loanRate,
      mortgageTerm: horizon,
      horizon,
    });
  }
  return Array.from({ length: horizon }, (_, i) => ({
    year: i + 1,
    interest: cashNeeded * pct(loanRate),
    principal: 0,
    balance: cashNeeded,
  }));
}

// { rows (year 0 to the horizon), loan, sale, difference, differencePct,
//   better: 'loan' | 'sell' | 'even' | null }. difference is borrow less sell;
// differencePct is that as a share of the sell path's ending net worth.
export function compareLoanVsSale(v) {
  const horizon = Math.max(0, Math.floor(v.horizon));
  const sale = saleToRaise(v);
  const maxLoan = v.positionValue * pct(v.maxLtv);
  const withinLtv = v.cashNeeded <= maxLoan;

  const growth = pct(v.stockReturn);
  const monthly = (1 + growth) ** (1 / 12) - 1;
  // What a dollar paid in at each month end of a year is worth, in total, at its end.
  const yearOfDeposits = monthly === 0 ? 12 : growth / monthly;

  let shares = v.positionValue;
  let kept = sale.remaining;
  let invested = 0;
  let paymentsToDate = 0;
  const row = (year, loanBalance) => ({
    year,
    shareValue: shares,
    loanBalance,
    paymentsToDate,
    loanNetWorth: shares - loanBalance,
    keptShareValue: kept,
    investedPayments: invested,
    saleNetWorth: kept + invested,
    difference: shares - loanBalance - (kept + invested),
  });

  const rows = [row(0, v.cashNeeded)];
  for (const { year, interest, principal, balance } of loanSchedule(v, horizon)) {
    const paid = interest + principal;
    shares *= 1 + growth;
    kept *= 1 + growth;
    invested = invested * (1 + growth) + (paid / 12) * yearOfDeposits;
    paymentsToDate += paid;
    rows.push(row(year, balance));
  }

  const end = rows[rows.length - 1];
  const comparable = withinLtv && sale.shortfall === 0;
  const difference = comparable ? end.difference : null;
  let better = null;
  if (comparable) better = Math.abs(difference) < 0.5 ? 'even' : difference > 0 ? 'loan' : 'sell';
  return {
    rows,
    loan: { amount: v.cashNeeded, maxLoan, withinLtv },
    sale,
    difference,
    differencePct:
      comparable && end.saleNetWorth !== 0 ? (difference / Math.abs(end.saleNetWorth)) * 100 : null,
    better,
  };
}

const DRIVERS = [
  { id: 'stockReturn', label: 'Stock return', min: -20, max: 40 },
  { id: 'loanRate', label: 'Loan interest rate', min: 0, max: 30 },
];

const STEPS = 240;
const fmt = (n) => `${Number(n.toFixed(1))}%`;

// The value nearest the entered one at which borrowing and selling swap places,
// or null. A scan finds the bracket, then bisection narrows it.
function flipPoint(v, { id, min, max }) {
  const ahead = (x) => compareLoanVsSale({ ...v, [id]: x }).difference >= 0;
  const xs = Array.from({ length: STEPS + 1 }, (_, i) => min + ((max - min) * i) / STEPS);
  const signs = xs.map(ahead);
  let best = null;
  for (let i = 0; i < STEPS; i++) {
    if (signs[i] === signs[i + 1]) continue;
    const mid = (xs[i] + xs[i + 1]) / 2;
    if (best == null || Math.abs(mid - v[id]) < Math.abs(best.mid - v[id])) best = { i, mid };
  }
  if (!best) return null;
  let lo = xs[best.i];
  let hi = xs[best.i + 1];
  for (let k = 0; k < 40; k++) {
    const m = (lo + hi) / 2;
    if (ahead(m) === signs[best.i]) lo = m;
    else hi = m;
  }
  return { at: (lo + hi) / 2, borrowAbove: !signs[best.i] };
}

// One { id, label, flip, text } per driver, flip being the threshold or null.
// Empty when there is nothing to compare.
export function breakeven(v) {
  const { better } = compareLoanVsSale(v);
  if (better == null) return [];
  return DRIVERS.map((d) => {
    const { id, label, min, max } = d;
    // With nothing borrowed the paths are identical at every value.
    const found = v.cashNeeded > 0 && v.horizon >= 1 ? flipPoint(v, d) : null;
    if (!found) {
      // Judge the searched range, not the entered value, which may lie outside it.
      const gap = compareLoanVsSale({ ...v, [id]: min }).difference;
      const inRange = Math.abs(gap) < 0.5 ? 'even' : gap > 0 ? 'loan' : 'sell';
      const verdict = {
        loan: `borrowing wins across ${min}% to ${max}%`,
        sell: `selling wins across ${min}% to ${max}%`,
        even: 'the two paths come out even',
      }[inRange];
      return {
        id,
        label,
        flip: null,
        text: `${label}: ${verdict}; this assumption does not change the verdict.`,
      };
    }
    const [borrow, sell] = found.borrowAbove ? ['above', 'below'] : ['below', 'above'];
    return {
      id,
      label,
      flip: found.at,
      text: `${label}: borrowing wins if it is ${borrow} ${fmt(found.at)}; selling wins if it is ${sell} (you entered ${fmt(v[id])}).`,
    };
  });
}
