// The retirement calculator's CSV downloads. Pure (strings only, no DOM) so it runs under node.
// Headers stay plain ASCII so spreadsheets read the files without being told the encoding.
import { shares } from './retire-chart-data.js';

const BAND_HEADS = [
  ['broke', 'Broke (%)'],
  ['under1', 'Below start (%)'],
  ['under2', '1-2x start (%)'],
  ['under5', '2-5x start (%)'],
  ['over5', '5x+ start (%)'],
  ['dead', 'Passed away (%)'],
];

// To the cent; adding zero turns -0 into 0.
const number = (n) => String(Math.round(n * 100) / 100 + 0);
const csv = (rows) => rows.map((r) => r.join(',')).join('\r\n') + '\r\n';

// Every year of every historical cycle. `result` is simulate(inputs, market, { perCycle: true }).
export function cyclesCsv(result) {
  const rows = [
    [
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
    ],
  ];
  for (const c of result.perCycle)
    for (const r of c.rows)
      rows.push([
        c.startYear,
        r.year,
        r.age,
        ...[
          r.lifestyle,
          r.income,
          r.expense,
          r.tax,
          r.withdrawal,
          r.fee,
          r.balance,
          r.realBalance,
        ].map(number),
        c.failedAge !== null && r.age >= c.failedAge ? 'Broke' : 'Alive',
      ]);
  return csv(rows);
}

// The odds of each outcome by age, the same figures as the chart. `model` is chartModel()'s answer
// and `mode` is 'real' or 'nominal'.
export function oddsCsv(model, mode) {
  const rows = [
    [
      'Age reached',
      ...BAND_HEADS.map(([, head]) => head),
      'Median balance of cycles with money',
      'Dollars',
    ],
  ];
  for (const p of model.points) {
    const s = shares(p, mode);
    rows.push([
      p.age,
      ...BAND_HEADS.map(([key]) => number(s[key] * 100)),
      p.median[mode] === null ? '' : number(p.median[mode]),
      mode === 'real' ? "today's" : 'nominal',
    ]);
  }
  return csv(rows);
}
