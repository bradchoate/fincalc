import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { simulate } from '../site/retire.js';
import { lifeExpectancy, survival, ageAtDeath, combine, TABLES } from '../site/mortality.js';
import { parseSsa, parseXtbml, splice } from '../scripts/update-mortality.mjs';

const read = (f) => JSON.parse(readFileSync(new URL(`../site/data/${f}`, import.meta.url)));
const data = read('mortality.json');
const market = read('shiller.json');
const SEXES = ['M', 'F'];
const KEYS = ['average', 'healthier', 'lessHealthy'];
const plan = {
  balance: 1_000_000,
  spending: 50_000,
  retireAge: 55,
  endAge: 100,
  stocks: 60,
  bonds: 40,
  cash: 0,
};
const result = simulate(plan, market, { perCycle: true });
const close = (a, b, within, msg) => assert.ok(Math.abs(a - b) <= within, `${msg}: ${a} vs ${b}`);
const total = (row) => Object.values(row).reduce((s, x) => s + x, 0);

test('the three tables have friendly labels', () => {
  assert.deepEqual(
    TABLES.map((t) => [t.value, t.label]),
    [
      ['average', 'Average American'],
      ['healthier', 'Healthier than average'],
      ['lessHealthy', 'Less healthy than average'],
    ],
  );
});

test('every table covers every retirement age with probabilities, for both sexes', () => {
  for (const key of KEYS)
    for (const sex of SEXES) {
      const { firstAge, q } = data.tables[key][sex];
      assert.ok(firstAge <= 30, `${key} ${sex} starts at ${firstAge}`);
      assert.ok(firstAge + q.length > 110, `${key} ${sex} ends too young`);
      assert.ok(q.every((x) => x >= 0 && x <= 1));
    }
});

test('life expectancy matches the published SSA values within rounding', () => {
  for (const sex of SEXES)
    for (let age = 30; age <= 100; age++) {
      const published = data.published[sex][age];
      close(lifeExpectancy(data, 'average', sex, age), published, 0.02, `${sex} ${age}`);
    }
  // Spot checks against the 2023 period table on ssa.gov.
  close(lifeExpectancy(data, 'average', 'M', 0), 75.79, 0.02, 'male at birth');
  close(lifeExpectancy(data, 'average', 'F', 0), 81.06, 0.02, 'female at birth');
});

test('healthier lives longer than average, less healthy shorter', () => {
  for (const sex of SEXES)
    for (let age = 30; age <= 80; age++) {
      const [avg, more, less] = KEYS.map((k) => lifeExpectancy(data, k, sex, age));
      assert.ok(more > avg && avg > less, `${sex} ${age}: ${less} ${avg} ${more}`);
    }
});

test('survival starts at certain, only falls, and follows the table', () => {
  const s = survival(data, { sex: 'M', health: 'average', age: 65, years: 60 });
  assert.equal(s.length, 61);
  assert.equal(s[0], 1);
  close(s[1], 1 - data.tables.average.M.q[65], 1e-12, 'first year');
  assert.ok(s.every((x, i) => i === 0 || x <= s[i - 1]));
  // Past the end of the table nobody is left.
  assert.equal(s[60], 0);
});

test('an unknown table, sex or age is refused', () => {
  assert.throws(() => lifeExpectancy(data, 'robust', 'M', 65), RangeError);
  assert.throws(() => lifeExpectancy(data, 'average', 'X', 65), RangeError);
  assert.throws(() => lifeExpectancy(data, 'average', 'M', 200), RangeError);
});

test('age at death: the median and 90th percentile of those alive at that age', () => {
  const d = { tables: { average: { M: { firstAge: 60, q: [0, 0.4, 0.5, 1] } } } };
  // Alive at 60, 61: 1; at 62: 0.6; at 63: 0.3; at 64: 0.
  const r = ageAtDeath(d, { sex: 'M', health: 'average', age: 60 });
  close(r.median, 62 + 1 / 3, 1e-9, 'median');
  close(r.p90, 63 + 2 / 3, 1e-9, '90th');
});

test('probabilities sum to 100% for every year, in every table', () => {
  for (const health of KEYS)
    for (const sex of SEXES) {
      const out = combine(result, data, { sex, health });
      assert.equal(out.years.length, 45);
      for (const y of out.years)
        for (const money of ['nominal', 'real']) {
          close(total(y[money]), 1, 1e-9, `${health} ${sex} age ${y.age}`);
          assert.ok(Object.values(y[money]).every((p) => p >= 0 && p <= 1));
        }
    }
});

test('each year is dead, or a balance bucket weighted by the chance of being alive', () => {
  const out = combine(result, data, { sex: 'F', health: 'average' });
  const alive = survival(data, { sex: 'F', health: 'average', age: 55, years: 45 });
  const t = 30;
  const y = out.years[t];
  assert.equal(y.age, 85);
  // A row holds the balances at the end of its year, so survival to the end of it.
  close(y.real.dead, 1 - alive[t + 1], 1e-12, 'dead');
  close(y.real.broke, (alive[t + 1] * result.years[t].real.broke) / result.cycles, 1e-12, 'broke');
  close(
    y.nominal.over5,
    (alive[t + 1] * result.years[t].nominal.over5) / result.cycles,
    1e-12,
    '5x+',
  );
});

test('lifetime ruin counts a cycle only if still alive when the money runs out', () => {
  // Two cycles over three years; one runs short at the start of the third.
  const r = {
    cycles: 2,
    years: [60, 61, 62].map((age, t) => {
      const row = {
        broke: t === 2 ? 1 : 0,
        under1: t === 2 ? 1 : 2,
        under2: 0,
        under5: 0,
        over5: 0,
      };
      return { age, nominal: row, real: row };
    }),
    perCycle: [{ failedAge: 62 }, { failedAge: null }],
  };
  const d = { tables: { average: { M: { firstAge: 60, q: [0.1, 0.2, 0.5, 1] } } } };
  const out = combine(r, d, { sex: 'M', health: 'average' });
  close(out.lifetimeRuin, (0.9 * 0.8) / 2, 1e-12, 'ruin');
});

test('switching sex or table changes the result', () => {
  const run = (sex, health) => combine(result, data, { sex, health });
  const base = run('M', 'average');
  assert.ok(base.lifetimeRuin > 0 && base.lifetimeRuin < 1);
  assert.ok(run('F', 'average').lifetimeRuin > base.lifetimeRuin);
  assert.ok(run('M', 'healthier').lifetimeRuin > base.lifetimeRuin);
  assert.ok(run('M', 'lessHealthy').lifetimeRuin < base.lifetimeRuin);
  assert.notDeepEqual(run('F', 'average').years, base.years);
  assert.ok(run('F', 'average').deathAge.median > base.deathAge.median);
});

test('combine needs the per-cycle results', () => {
  assert.throws(
    () => combine(simulate(plan, market), data, { sex: 'M', health: 'average' }),
    RangeError,
  );
});

test('the refresh script reads the SSA page', () => {
  const cell = (x) => `<td>  ${x}</td>`;
  const row = (c) =>
    `<tr >\n<td align="center">   ${c[0]}</td>${c.slice(1).map(cell).join('')}</tr>`;
  const html = `<b>Period Life Table, 2023, as used in the 2026 Trustees Report</b><table>
    <tr class="x"><th>Exact age</th></tr>
    ${row([0, '0.006015', '100,000', '75.79', '0.005125', '100,000', '81.06'])}
    ${row([1, '0.000479', '99,399', '75.25', '0.000392', '99,487', '80.48'])}
  </table>`;
  const t = parseSsa(html);
  assert.equal(t.title, 'Period Life Table, 2023, as used in the 2026 Trustees Report');
  assert.deepEqual(t.M, { firstAge: 0, q: [0.006015, 0.000479], e: [75.79, 75.25] });
  assert.deepEqual(t.F, { firstAge: 0, q: [0.005125, 0.000392], e: [81.06, 80.48] });
  assert.throws(() => parseSsa('<html>Access Denied</html>'), /SSA/);
});

test('the refresh script reads the last (ultimate) table of an SOA file', () => {
  const xml = `<XTbML><TableName>Some Table</TableName>
    <Table><Axis t="18"><Axis><Y t="1">0.9</Y></Axis></Axis></Table>
    <Table><Axis><Y t="18">0.001</Y><Y t="19">2E-3</Y></Axis></Table></XTbML>`;
  assert.deepEqual(parseXtbml(xml), { name: 'Some Table', firstAge: 18, q: [0.001, 0.002] });
  assert.throws(() => parseXtbml('<html></html>'), /SOA/);
});

test('splicing takes the working-age rates below an age and the retiree rates from it', () => {
  const young = { firstAge: 18, q: [1, 2, 3] };
  const old = { firstAge: 19, q: [20, 30, 40] };
  assert.deepEqual(splice(young, old, 20), { firstAge: 18, q: [1, 2, 30, 40] });
});
