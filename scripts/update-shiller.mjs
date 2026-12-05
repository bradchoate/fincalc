// Rebuilds site/data/shiller.json, the yearly US market history the retirement
// simulation replays, from Prof. Robert Shiller's monthly dataset.
//
// Run it once a year, after the January data lands:
//   1. Download ie_data.xls from https://shillerdata.com (the "Data" sheet is the
//      one that matters) and save that sheet as CSV, e.g. ie_data.csv.
//   2. node scripts/update-shiller.mjs ie_data.csv
// The cash (3-month T-bill) series is fetched from FRED (TB3MS) by the script.
import { readFileSync, writeFileSync } from 'node:fs';

const FRED = 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=TB3MS';
const file = new URL('../site/data/shiller.json', import.meta.url);

// Columns of Shiller's Data sheet (0-based).
const COL = { date: 0, cpi: 4, gs10: 6, realStockTotalReturn: 9, realBondTotalReturn: 18 };

// T-bill data starts in 1934. Before that, cash is approximated as the 10-year
// yield less this many percentage points (never below zero).
export const CASH_SPREAD_BEFORE_TBILLS = 1;

// Splits one CSV line, honouring double quotes.
function cells(line) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === ',' && !quoted) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

// Monthly rows keyed "YYYY-M" from the Data sheet's CSV. Rows that do not start
// with a date like 1871.01 (titles, headers, footnotes) are skipped. The date
// is a number, so October reads 1871.1: the month is the fraction times 100.
export function parseShiller(csv) {
  const months = new Map();
  for (const line of String(csv).split(/\r?\n/)) {
    const c = cells(line);
    const date = Number(c[COL.date]);
    if (!/^\d{4}\.\d+$/.test(c[COL.date].trim())) continue;
    const year = Math.floor(date);
    const month = Math.round((date - year) * 100);
    const row = {
      cpi: Number(c[COL.cpi]),
      gs10: Number(c[COL.gs10]),
      stock: Number(c[COL.realStockTotalReturn]),
      bond: Number(c[COL.realBondTotalReturn]),
    };
    if ([row.cpi, row.gs10, row.stock, row.bond].every(Number.isFinite))
      months.set(`${year}-${month}`, row);
  }
  return months;
}

// FRED's TB3MS as { "YYYY-M": percent per year }.
export function parseBills(csv) {
  const bills = new Map();
  for (const line of String(csv).trim().split(/\r?\n/).slice(1)) {
    const [date, value] = line.split(',');
    const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(date);
    if (m && value !== '' && Number.isFinite(Number(value)))
      bills.set(`${m[1]}-${Number(m[2])}`, Number(value));
  }
  return bills;
}

const round = (n) => Math.round(n * 1e5) / 1e5;

// One year runs from January to the next January, so a year is only complete
// once the following January is in the data. Returns are nominal, as fractions.
export function buildDataset(months, bills) {
  const years = [];
  const firstYear = Math.min(...[...months.keys()].map((k) => Number(k.split('-')[0])));
  for (let y = firstYear; months.has(`${y}-1`) && months.has(`${y + 1}-1`); y++) {
    const from = months.get(`${y}-1`);
    const to = months.get(`${y + 1}-1`);
    const inflation = to.cpi / from.cpi - 1;
    const nominal = (a, b) => (b / a) * (1 + inflation) - 1;
    let cash;
    if (bills.has(`${y}-1`)) {
      cash = 1;
      for (let m = 1; m <= 12; m++) cash *= 1 + (bills.get(`${y}-${m}`) ?? 0) / 1200;
      cash -= 1;
    } else cash = Math.max(0, from.gs10 - CASH_SPREAD_BEFORE_TBILLS) / 100;
    years.push({
      stocks: nominal(from.stock, to.stock),
      bonds: nominal(from.bond, to.bond),
      cash,
      inflation,
    });
  }
  if (!years.length) throw new Error('no complete years found in the Shiller data');
  const column = (k) => years.map((y) => round(y[k]));
  return {
    firstYear,
    lastYear: firstYear + years.length - 1,
    stocks: column('stocks'),
    bonds: column('bonds'),
    cash: column('cash'),
    inflation: column('inflation'),
  };
}

// Pretty enough to diff: one array per line.
export function formatDataset(data, updated) {
  const head = {
    source: 'Robert J. Shiller, Irrational Exuberance data (https://shillerdata.com)',
    cash: `3-month T-bill (FRED TB3MS) from 1934; before that the 10-year yield less ${CASH_SPREAD_BEFORE_TBILLS} point`,
    note: 'Nominal annual returns as fractions, January to January. Stocks and bonds are total returns.',
    updated,
  };
  const arrays = ['stocks', 'bonds', 'cash', 'inflation']
    .map((k) => `  "${k}": ${JSON.stringify(data[k])}`)
    .join(',\n');
  const meta = Object.entries(head)
    .map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`)
    .join(',\n');
  return `{\n${meta},\n  "firstYear": ${data.firstYear},\n  "lastYear": ${data.lastYear},\n${arrays}\n}\n`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const path = process.argv[2];
  if (!path) throw new Error('usage: node scripts/update-shiller.mjs <ie_data.csv>');
  const res = await fetch(FRED);
  if (!res.ok) throw new Error(`FRED answered ${res.status}`);
  const data = buildDataset(parseShiller(readFileSync(path, 'utf8')), parseBills(await res.text()));
  writeFileSync(file, formatDataset(data, new Date().toISOString().slice(0, 10)));
  console.log(`shiller.json: ${data.firstYear} to ${data.lastYear}`);
}
