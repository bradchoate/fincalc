import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loanDefaults } from '../site/loan-vs-sell.js';
import { engineValues, loanResults, loanResultsHtml } from '../site/loan-vs-sell-results.js';
import { breakeven, compareLoanVsSale } from '../site/loanvssale.js';
import { formatMoney, lineChartSvg } from '../site/results.js';

const form = (extra = {}) => ({ ...loanDefaults(), ...extra });

test('form values are renamed to what the engine reads', () => {
  const v = engineValues(form({ taxRate: 23, ltv: 40, years: 8 }));
  assert.equal(v.capitalGainsTaxRate, 23);
  assert.equal(v.maxLtv, 40);
  assert.equal(v.horizon, 8);
});

test('ending net worth, difference and verdict come from the engine', () => {
  const r = loanResults(form({ stockReturn: 12 }));
  const engine = compareLoanVsSale(engineValues(form({ stockReturn: 12 })));
  const end = engine.rows.at(-1);
  assert.equal(engine.better, 'loan');
  const html = loanResultsHtml(r);
  assert.match(html, /Borrow against the shares/);
  for (const n of [end.loanNetWorth, end.saleNetWorth, Math.abs(engine.difference)])
    assert.ok(html.includes(formatMoney(n)), formatMoney(n));
  assert.ok(html.includes(`${Math.abs(engine.differencePct).toFixed(1)}%`));
});

test('a falling stock names selling as the better choice', () => {
  const html = loanResultsHtml(loanResults(form({ stockReturn: -5 })));
  assert.match(html, /m-hero-figure"><span>Sell shares</);
});

test('the table and the graph cover year 0 to the horizon on both paths', () => {
  const { section } = loanResults(form({ years: 7 }));
  assert.equal(section.rows.length, 8);
  assert.deepEqual(
    section.series.map((s) => s.points.length),
    [8, 8],
  );
  const end = compareLoanVsSale(engineValues(form({ years: 7 }))).rows.at(-1);
  assert.equal(section.series[0].points.at(-1).y, end.loanNetWorth);
  assert.equal(section.series[1].points.at(-1).y, end.saleNetWorth);
  for (const row of section.rows) assert.equal(row.length, section.columns.length);
  assert.deepEqual(
    section.tipCols.map((c) => section.columns[c]),
    ['Borrow: net worth', 'Sell: net worth'],
  );
  const html = loanResultsHtml(loanResults(form()));
  assert.match(html, /<svg /);
  assert.match(html, /<table>/);
});

test('the breakeven notes are shown', () => {
  const html = loanResultsHtml(loanResults(form()));
  for (const b of breakeven(engineValues(form()))) assert.ok(html.includes(b.text), b.text);
});

test('the margin-call callout says how far the stock can fall', () => {
  // $100,000 borrowed at a 50% limit needs $200,000 of stock: 60% below $500,000.
  const html = loanResultsHtml(loanResults(form()));
  assert.match(html, /Margin call risk/);
  assert.match(html, /more than 60%/);
  assert.match(html, /\$200,000/);
  assert.match(html, /sell your shares/);
  assert.match(html, /do not include/);
});

test('the margin-call cushion is never rounded up', () => {
  // The limit is reached at a 59.998% fall, which must not read as 60%.
  const html = loanResultsHtml(loanResults(form({ cashNeeded: 100005 })));
  assert.match(html, /more than 59%/);
});

test('borrowing right at the limit warns that any fall breaches it', () => {
  const html = loanResultsHtml(loanResults(form({ cashNeeded: 250000 })));
  assert.match(html, /any fall/);
});

test('a loan over the limit gives a reason and no verdict', () => {
  const r = loanResults(form({ cashNeeded: 300000 }));
  assert.equal(r.section, undefined);
  const html = loanResultsHtml(r);
  assert.match(html, /would not lend/);
  assert.doesNotMatch(html, /<svg |m-hero/);
});

test('a position too small to net the cash gives a reason and no verdict', () => {
  const r = loanResults(
    form({ cashNeeded: 450000, ltv: 95, costBasis: 0, taxRate: 20, positionValue: 500000 }),
  );
  assert.equal(r.section, undefined);
  assert.match(loanResultsHtml(r), /selling every share would still leave you \$50,000 short/);
});

test('invalid inputs ask for a fix instead of showing results', () => {
  const html = loanResultsHtml(loanResults(form({ years: NaN })));
  assert.match(html, /Fix the highlighted values/);
  assert.doesNotMatch(html, /<svg |NaN/);
});

test('the line labels sit inside the chart, not clipped at its top', () => {
  const svg = lineChartSvg(loanResults(form()).section);
  const labels = [...svg.matchAll(/y="([\d.]+)"[^>]*>(?:Borrow|Sell)<\/text>/g)];
  assert.equal(labels.length, 2);
  // 12px text needs its baseline at least that far down.
  for (const [, y] of labels) assert.ok(Number(y) >= 12, y);
});

test('large amounts are shortened on the axis so they are not cut off', () => {
  const big = form({ positionValue: 100e6, cashNeeded: 20e6, years: 50 });
  const svg = lineChartSvg(loanResults(big).section);
  const axis = [...svg.matchAll(/text-anchor="end" font-size="12">(\$[^<]*)</g)].map((m) => m[1]);
  assert.equal(axis.length, 5);
  for (const label of axis) assert.ok(label.length <= 7, label);
  assert.match(axis.at(-1), /^\$[\d.]+B$/);
});
