// Results view for the stock-backed loan vs. selling shares calculator: the verdict, ending net
// worth, graph and table, breakeven notes and margin-call warning. Pure (data in, strings out).
import { invalidFields } from './loan-vs-sell.js';
import { breakeven, compareLoanVsSale } from './loanvssale.js';
import { chartHtml, formatMoney, tableHtml } from './results.js';

const CHOICES = { loan: 'Borrow against the shares', sell: 'Sell shares', even: 'About even' };

// Short amounts for the chart's narrow axis margin.
const compact = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
});

// The form's field ids, renamed to what the engine reads.
export const engineValues = ({ taxRate, ltv, years, ...rest }) => ({
  ...rest,
  capitalGainsTaxRate: taxRate,
  maxLtv: ltv,
  horizon: years,
});

const COLUMNS = [
  'Year',
  'Borrow: shares',
  'Borrow: loan balance',
  'Borrow: net worth',
  'Sell: shares kept',
  'Sell: payments invested',
  'Sell: net worth',
  'Borrow minus sell',
];

function netWorthSection(rows) {
  const series = (label, key) => ({ label, points: rows.map((r) => ({ x: r.year, y: r[key] })) });
  return {
    id: 'loan-net-worth',
    title: 'Net worth',
    columns: COLUMNS,
    rows: rows.map((r) => [
      String(r.year),
      ...[
        r.shareValue,
        r.loanBalance,
        r.loanNetWorth,
        r.keptShareValue,
        r.investedPayments,
        r.saleNetWorth,
        r.difference,
      ].map(formatMoney),
    ]),
    series: [series('Borrow', 'loanNetWorth'), series('Sell', 'saleNetWorth')],
    tipCols: [3, 6],
    tipExtra: 7,
    markerX: null,
    headroom: 1.08,
    axisFormat: (n) => compact.format(n),
  };
}

// How far the stock can fall, right after borrowing, before the loan is over the limit.
function marginCall({ cashNeeded, positionValue, ltv, repayment }) {
  const floor = cashNeeded / (ltv / 100);
  // Rounded down, so the cushion is never overstated; the epsilon absorbs float error.
  const drop = Math.floor((1 - floor / positionValue) * 100 + 1e-9);
  const trigger =
    drop < 1
      ? `Your loan starts within 1% of your ${ltv}% loan-to-value limit, so even a very small fall in the stock price (at the limit, any fall) would breach it.`
      : `If your stock falls more than ${drop}% soon after you borrow (to below ${formatMoney(floor)}), the loan would be over your ${ltv}% loan-to-value limit.`;
  const later =
    repayment === 'amortizing'
      ? ' As you pay the loan down, the stock could fall further before this happens.'
      : '';
  return `${trigger}${later} The lender can then demand more cash or collateral, or sell your shares for you, possibly at a low price and with tax due on the gain. The net worth figures here do not include that risk: they assume a steady return and no forced sale.`;
}

// { problem } when there is nothing to compare, otherwise the pieces of the results view.
export function loanResults(form) {
  if (Object.keys(invalidFields(form)).length)
    return { problem: 'Fix the highlighted values to see results.' };
  const v = engineValues(form);
  const result = compareLoanVsSale(v);
  if (!result.loan.withinLtv)
    return {
      problem: `No comparison: the lender would not lend more than ${formatMoney(result.loan.maxLoan)} against this stock.`,
    };
  if (result.sale.shortfall > 0)
    return {
      problem: `No comparison: selling every share would still leave you ${formatMoney(result.sale.shortfall)} short of the cash you need after tax.`,
    };
  return {
    result,
    end: result.rows[result.rows.length - 1],
    section: netWorthSection(result.rows),
    breakeven: breakeven(v),
    marginCall: marginCall(form),
  };
}

const tile = (label, value) =>
  `<div class="m-tile"><h3>${label}</h3><p class="m-big">${value}</p></div>`;

export function loanResultsHtml(r) {
  if (r.problem) return `<p class="placeholder">${r.problem}</p>`;
  const { result, end, section } = r;
  const { better, difference, differencePct, sale } = result;
  const pct = differencePct == null ? '' : `${Math.abs(differencePct).toFixed(1)}%`;
  const lead =
    better === 'even'
      ? 'The two paths end with the same net worth.'
      : `Ends ${formatMoney(Math.abs(difference))} ahead of ${better === 'loan' ? 'selling' : 'borrowing'}${pct && ` (a gap of ${pct} of the selling result)`}.`;
  const hero = `<div class="m-hero"><p class="m-hero-label">Better long-term choice at year ${end.year}</p><p class="m-hero-figure"><span>${CHOICES[better]}</span></p><p class="m-hero-sub">${lead}</p></div>`;
  const tiles = `<div class="m-tiles">${tile(`Borrow: net worth, year ${end.year}`, formatMoney(end.loanNetWorth))}${tile(`Sell: net worth, year ${end.year}`, formatMoney(end.saleNetWorth))}${tile('Borrow minus sell', `${formatMoney(difference)}${pct && ` <small>(${difference < 0 ? '-' : '+'}${pct})</small>`}`)}</div>`;
  const warning = `<div class="loan-risk" role="note"><h2>Margin call risk</h2><p>${r.marginCall}</p></div>`;
  const how = `<p>Borrowing keeps every share; its net worth is the shares less the loan still owed. Selling to get your cash means selling ${formatMoney(sale.grossSale)} of stock and paying ${formatMoney(sale.tax)} in tax; that path then invests the same amounts the borrower pays on the loan, so both spend the same cash. Neither figure deducts tax on gains you have not sold.</p>`;
  const graph = `<section class="result"><h2>Net worth over time</h2>${how}${chartHtml(section)}<details class="loan-table"><summary>Show table</summary><div class="table-wrap">${tableHtml(section)}</div></details></section>`;
  const flips = `<section class="result"><h2>What would change the answer</h2><p>Each line changes one assumption and holds the rest as you entered them.</p><ul>${r.breakeven.map((b) => `<li>${b.text}</li>`).join('')}</ul></section>`;
  return `${hero}${tiles}${warning}${graph}${flips}`;
}
