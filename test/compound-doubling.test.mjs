import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compoundDefaults,
  doublingBase,
  doublingPlan,
  doublingPoints,
  inTodaysDollars,
  simulateCompound,
} from '../site/compound.js';
import { compoundChartHtml, doublingListHtml } from '../site/compound-chart.js';

const run = (over = {}) => {
  const v = { ...compoundDefaults(), ...over };
  const nominal = simulateCompound(v);
  return { v, r: v.basis === 'today' ? inTodaysDollars(nominal, v.inflation) : nominal };
};
const money = (n) => `$${Math.round(n).toLocaleString('en-US')}`;

test('lump sum only: doubles on the exact schedule, every 72/rate-ish years', () => {
  const { v, r } = run({ monthly: 0, start: 10000, rate: 7, years: 30, frequency: 'annually' });
  const pts = doublingPoints(r.years, doublingBase(v));
  assert.deepEqual(
    pts.map((p) => p.multiple),
    [2, 4],
  );
  const exact = Math.log(2) / Math.log(1.07);
  pts.forEach((p, i) => assert.ok(Math.abs(p.year - exact * (i + 1)) < 0.01, `${p.multiple}x`));
});

test('contributions count: the markers sit on the whole balance and come earlier', () => {
  const { v, r } = run();
  const pts = doublingPoints(r.years, doublingBase(v));
  assert.ok(pts.length >= 2);
  const lump = Math.log(2) / Math.log1p(v.rate / 100);
  assert.ok(pts[0].year < lump);
  for (const p of pts) {
    const before = r.years.filter((y) => y.year <= p.year).pop();
    const after = r.years.find((y) => y.year >= p.year);
    assert.ok((before?.balance ?? v.start) <= p.amount + 1e-6 && after.balance >= p.amount - 1e-6);
  }
});

test('tax-deferred base is the after-tax starting balance', () => {
  const v = { ...compoundDefaults(), start: 10000, accountType: 'deferred', taxRate: 30 };
  assert.equal(doublingBase(v), 7000);
  assert.equal(doublingBase({ ...v, accountType: 'interest' }), 10000);
});

test('live: a higher return brings the first doubling sooner', () => {
  const a = run({ rate: 5 });
  const b = run({ rate: 9 });
  assert.ok(doublingPlan(b.v, b.r).points[0].year < doublingPlan(a.v, a.r).points[0].year);
});

test('empty states: no start, no growth, no doubling in the term', () => {
  let { v, r } = run({ start: 0 });
  let plan = doublingPlan(v, r);
  assert.equal(plan.points.length, 0);
  assert.match(plan.empty, /starting balance/);
  ({ v, r } = run({ rate: 0 }));
  plan = doublingPlan(v, r);
  assert.equal(plan.points.length, 0);
  assert.match(plan.empty, /zero or less/);
  ({ v, r } = run({ monthly: 0, rate: 2, years: 5 }));
  plan = doublingPlan(v, r);
  assert.equal(plan.points.length, 0);
  assert.match(plan.empty, /within 5 years/);
  const html = compoundChartHtml(r.years, money, null, null, null, null, plan);
  assert.ok(!html.includes('cc-dbl-dot'));
  assert.match(html, /cc-dbl-empty/);
});

test('next doubling past the term is named', () => {
  const { v, r } = run({ monthly: 0, start: 10000, rate: 7, years: 25, frequency: 'annually' });
  const plan = doublingPlan(v, r);
  assert.equal(plan.points.length, 2);
  assert.equal(plan.next.multiple, 8);
  assert.ok(Math.abs(plan.next.year - 3 * (Math.log(2) / Math.log(1.07))) < 0.01);
  assert.match(doublingListHtml(plan, money), /Next: 8× at 30\.7 years, past your term/);
});

test('chart draws a dot per doubling, a label that fits, and describes them', () => {
  const { v, r } = run();
  const plan = doublingPlan(v, r);
  const html = compoundChartHtml(r.years, money, null, null, null, null, plan);
  assert.equal((html.match(/class="cc-dbl-dot"/g) ?? []).length, plan.points.length);
  assert.match(html, /cc-dbl-label/);
  assert.match(html, /times your starting balance at/);
  assert.match(html, /id="compound-chart"/);
});

test('short term: labels are dropped before they overlap, dots stay', () => {
  const { v, r } = run({ monthly: 5000, start: 1000, rate: 30, years: 3 });
  const plan = doublingPlan(v, r);
  const html = compoundChartHtml(r.years, money, null, null, null, null, plan);
  const dots = (html.match(/class="cc-dbl-dot"/g) ?? []).length;
  const labels = (html.match(/class="cc-dbl-label"/g) ?? []).length;
  assert.equal(dots, plan.points.length);
  assert.ok(labels < dots, `${labels} labels for ${dots} dots`);
});

test('list shows only the last six and counts the earlier ones', () => {
  const points = Array.from({ length: 9 }, (_, i) => ({
    multiple: 2 ** (i + 1),
    amount: 1000 * 2 ** (i + 1),
    year: i + 1,
  }));
  const html = doublingListHtml({ points, next: null, empty: null }, money);
  assert.equal((html.match(/<li>/g) ?? []).length, 6);
  assert.match(html, /Plus 3 earlier doublings/);
  assert.match(html, /\+\$256,000 to \$512,000/);
});

// Boxes as the chart sees them: text from its x, y, anchor and size; discs from cx, cy, r.
const boxes = (html, cls) =>
  [
    ...html.matchAll(
      new RegExp(
        `<text class="${cls}" x="([\\d.]+)" y="([\\d.]+)" text-anchor="(\\w+)" font-size="13"[^>]*>([^<]*)</text>`,
        'g',
      ),
    ),
  ].map(([, x, y, a, t]) => {
    const w = t.length * 13 * 0.66 + 4;
    const x0 = a === 'end' ? +x - w : +x;
    return { x0, x1: x0 + w, y0: +y - 13, y1: +y + 4, t };
  });
const overlap = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

test('default inputs: no kept doubling label touches another label, a milestone dot or a vertical line', () => {
  const { v, r } = run();
  const plan = doublingPlan(v, r);
  const html = compoundChartHtml(r.years, money, null, 'future', null, 5, plan);
  const labels = boxes(html, 'cc-dbl-label');
  assert.ok(labels.length >= 1);
  labels.forEach((a, i) =>
    labels.slice(i + 1).forEach((b) => assert.ok(!overlap(a, b), `${a.t} / ${b.t}`)),
  );
  const ms = [
    ...html.matchAll(/<g class="cc-ms"[^>]*><circle cx="([\d.]+)" cy="([\d.]+)" r="11"/g),
  ].map(([, x, y]) => ({ x0: +x - 11, x1: +x + 11, y0: +y - 11, y1: +y + 11 }));
  const vlines = [
    ...html.matchAll(
      /<line x1="([\d.]+)" x2="[\d.]+" y1="[\d.]+" y2="[\d.]+" class="marker cc-(?:year-line|cross|stop)"/g,
    ),
  ].map(([, x]) => ({ x0: +x - 1, x1: +x + 1, y0: 0, y1: 1e6 }));
  for (const l of labels) {
    for (const m of ms) assert.ok(!overlap(l, m), `${l.t} over a milestone dot`);
    for (const m of vlines) assert.ok(!overlap(l, m), `${l.t} across a vertical line`);
  }
});
