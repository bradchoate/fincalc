// The retirement calculator's CSV downloads.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { combine } from '../site/mortality.js';
import { chartModel } from '../site/retire-chart-data.js';
import { cyclesCsv, oddsCsv } from '../site/retire-export.js';
import { simulate } from '../site/retire.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../site/data/${name}`, import.meta.url)));
const market = {
  firstYear: 2000,
  stocks: [0.1, 0.1, 0.1],
  bonds: [0, 0, 0],
  cash: [0, 0, 0],
  inflation: [0.1, 0.1, 0.1],
};
const inputs = {
  balance: 1000,
  spending: 100,
  retireAge: 65,
  endAge: 68,
  stocks: 100,
  bonds: 0,
  cash: 0,
  taxRate: 20,
  fee: 1,
  extras: [
    { amount: 30, fromAge: 65, toAge: 68 },
    { amount: -10, fromAge: 65, toAge: 66 },
  ],
};
const parse = (csv) => {
  assert.ok(csv.endsWith('\r\n'));
  const rows = csv
    .slice(0, -2)
    .split('\r\n')
    .map((line) => line.split(','));
  for (const r of rows) assert.equal(r.length, rows[0].length, r.join(','));
  // Plain ASCII, so Excel reads it without being told the encoding.
  assert.match(csv, /^[\x20-\x7e\r\n]*$/);
  return rows;
};
const records = (csv) => {
  const [head, ...rows] = parse(csv);
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
};

test('there is one row per year of every historical cycle, with the money split out', () => {
  const r = simulate(inputs, market, { perCycle: true });
  const [head] = parse(cyclesCsv(r));
  assert.deepEqual(head, [
    'Start year',
    'Calendar year',
    'Age during year',
    'Spending (nominal $)',
    'Extra income (nominal $)',
    'Extra expenses (nominal $)',
    'Taxes (nominal $)',
    'Withdrawal (nominal $)',
    'Fees (nominal $)',
    'End balance (nominal $)',
    "End balance (today's $)",
    'Status',
  ]);
  const rows = records(cyclesCsv(r));
  assert.equal(rows.length, 3);
  const [first] = rows;
  // Need 100 - 30 + 10 = 80, grossed up at 20% tax to 100. (1000 - 100) * 1.1 = 990, less a 1% fee.
  assert.deepEqual(Object.values(first), [
    '2000',
    '2000',
    '65',
    '100',
    '30',
    '10',
    '20',
    '100',
    '9.9',
    '980.1',
    '891',
    'Alive',
  ]);
  // The next year everything has grown with inflation and the one-off expense is over.
  assert.equal(rows[1]['Spending (nominal $)'], '110');
  assert.equal(rows[1]['Extra income (nominal $)'], '33');
  assert.equal(rows[1]['Extra expenses (nominal $)'], '0');
});

test('a cycle that runs out is marked broke from that year on', () => {
  const r = simulate({ ...inputs, balance: 150, fee: 0, extras: [] }, market, { perCycle: true });
  const rows = records(cyclesCsv(r));
  assert.deepEqual(
    rows.map((x) => x.Status),
    ['Alive', 'Broke', 'Broke'],
  );
  assert.equal(rows[2]['Withdrawal (nominal $)'], '0');
  assert.equal(rows[2]['End balance (nominal $)'], '0');
});

test('the odds summary gives percentages by age that add up', () => {
  const data = read('shiller.json');
  const full = { ...inputs, balance: 1000000, spending: 50000, retireAge: 55, endAge: 100 };
  const r = simulate({ ...full, extras: [] }, data, { perCycle: true });
  const model = chartModel(r, combine(r, read('mortality.json'), { sex: 'F', health: 'average' }), {
    ...full,
  });
  const [head] = parse(oddsCsv(model, 'real'));
  assert.deepEqual(head, [
    'Age reached',
    'Broke (%)',
    'Below start (%)',
    '1-2x start (%)',
    '2-5x start (%)',
    '5x+ start (%)',
    'Passed away (%)',
    'Median balance of cycles with money',
    'Dollars',
  ]);
  const rows = records(oddsCsv(model, 'real'));
  assert.equal(rows.length, 46);
  assert.equal(rows[0]['Age reached'], '55');
  assert.equal(rows.at(-1)['Age reached'], '100');
  assert.equal(rows[0].Dollars, "today's");
  for (const row of rows) {
    const sum = head.slice(1, 7).reduce((s, h) => s + Number(row[h]), 0);
    assert.ok(Math.abs(sum - 100) < 0.05, `${row['Age reached']}: ${sum}`);
  }
  assert.equal(records(oddsCsv(model, 'nominal'))[0].Dollars, 'nominal');
});
