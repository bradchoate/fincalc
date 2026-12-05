import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseShiller,
  parseBills,
  buildDataset,
  formatDataset,
  CASH_SPREAD_BEFORE_TBILLS,
} from '../scripts/update-shiller.mjs';

// Shiller's Data sheet: title rows, then Date, P, D, E, CPI, Fraction, GS10,
// then more columns, with the real total return price at column 9 and the real
// total bond return at column 18.
const row = (date, cpi, gs10, stock, bond) => {
  const c = Array(22).fill('');
  Object.assign(c, { 0: date, 4: cpi, 6: gs10, 9: stock, 18: bond });
  return c.join(',');
};
const csv = [
  'Stock Market Data Used in "Irrational Exuberance",,,',
  'Date,P,D,E,CPI',
  row('1933.01', 100, 3.5, 100, 1),
  row('1934.01', 110, 3, 150, 1.1),
  row('1935.1', 121, 2.5, 120, 1.2),
  row('1935.01', 121, 2.5, 120, 1.2),
  row('', 100, 1, 1, 1),
  '"Sept price is Sept 1st close",,,',
].join('\n');

test('the Data sheet is read by date, skipping titles and notes', () => {
  const months = parseShiller(csv);
  assert.deepEqual([...months.keys()].sort(), ['1933-1', '1934-1', '1935-1', '1935-10']);
  assert.equal(months.get('1934-1').cpi, 110);
  assert.equal(months.get('1935-10').stock, 120);
});

test('FRED bill yields are keyed by month', () => {
  const bills = parseBills('observation_date,TB3MS\n1934-01-01,0.72\n1934-02-01,\n1934-03-01,0.5');
  assert.deepEqual(
    [...bills.entries()],
    [
      ['1934-1', 0.72],
      ['1934-3', 0.5],
    ],
  );
});

test('years are only complete once the next January is known', () => {
  const c = Array.from({ length: 4 }, (_, i) =>
    row(`${1871 + i}.01`, 10 + i, 4, 100 + i, 1 + i / 10),
  );
  const d = buildDataset(parseShiller(c.join('\n')), new Map());
  assert.equal(d.firstYear, 1871);
  assert.equal(d.lastYear, 1873);
  assert.equal(d.inflation.length, 3);
  assert.equal(d.inflation[0], 0.1);
  // Real stock return 101/100 and inflation 10%: nominal = 1.01 * 1.1 - 1.
  assert.equal(d.stocks[0], Math.round((1.01 * 1.1 - 1) * 1e5) / 1e5);
  // Before T-bills: the 10-year yield less the spread.
  assert.equal(d.cash[0], (4 - CASH_SPREAD_BEFORE_TBILLS) / 100);
});

test('bills compound monthly once they exist', () => {
  const c = [row('1934.01', 10, 4, 100, 1), row('1935.01', 10, 4, 100, 1)].join('\n');
  const bills = new Map(Array.from({ length: 12 }, (_, i) => [`1934-${i + 1}`, 12]));
  const d = buildDataset(parseShiller(c), bills);
  assert.deepEqual([d.firstYear, d.lastYear], [1934, 1934]);
  assert.equal(d.cash[0], Math.round((1.01 ** 12 - 1) * 1e5) / 1e5);
});

test('the file keeps one array per line', () => {
  const text = formatDataset(
    {
      firstYear: 1871,
      lastYear: 1872,
      stocks: [0.1, 0.2],
      bonds: [0, 0],
      cash: [0, 0],
      inflation: [0, 0],
    },
    '2026-12-05',
  );
  const parsed = JSON.parse(text);
  assert.deepEqual(parsed.stocks, [0.1, 0.2]);
  assert.equal(parsed.updated, '2026-12-05');
  assert.ok(text.split('\n').length < 15);
});
