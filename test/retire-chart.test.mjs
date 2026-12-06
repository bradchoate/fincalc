// The retirement outcome chart: the numbers behind it, the SVG it draws and how the page drives it.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { combine } from '../site/mortality.js';
import { simulate } from '../site/retire.js';
import { defaults, toEngine } from '../site/retire-inputs.js';
import { exportSvg, spaghettiSvg, stackedSvg } from '../site/retire-chart.js';
import {
  BANDS,
  chartModel,
  cycleSentence,
  money,
  pointSentence,
  rankCycles,
  roundShares,
  shares,
  tableData,
} from '../site/retire-chart-data.js';

const site = new URL('../site/', import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, site), 'utf8'));
const market = read('data/shiller.json');
const mortality = read('data/mortality.json');

function model(over = {}, who = { sex: 'F', health: 'average' }) {
  const inputs = toEngine({ ...defaults(), ...over });
  const result = simulate(inputs, market, { perCycle: true });
  return chartModel(result, combine(result, mortality, who), inputs);
}

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
const sum = (o) => Object.values(o).reduce((s, v) => s + v, 0);

test('bands stack from broke at the bottom to passed away on top', () => {
  assert.deepEqual(
    BANDS.map((b) => b.key),
    ['broke', 'under1', 'under2', 'under5', 'over5', 'dead'],
  );
});

test('the ages run from retirement to the plan age, starting with everyone alive', () => {
  const m = model();
  assert.equal(m.points[0].age, 55);
  assert.equal(m.points.at(-1).age, 100);
  assert.equal(m.points.length, 46);
  assert.equal(shares(m.points[0], 'real').under2, 1);
  assert.equal(shares(m.points[0], 'real').dead, 0);
  assert.ok(m.cycles.length >= 100);
});

test('every age splits into 100% of outcomes, with or without the passed away', () => {
  const m = model({ spending: 60000 });
  for (const mode of ['real', 'nominal'])
    for (const p of m.points) {
      near(sum(shares(p, mode)), 1);
      const living = shares(p, mode, true);
      near(sum(living), 1);
      assert.equal(living.dead, 0);
    }
});

test('hiding the passed away rescales to the living', () => {
  const p = model({ spending: 60000 }).points[30];
  const all = shares(p, 'real');
  const living = shares(p, 'real', true);
  near(living.broke, all.broke / (1 - all.dead));
});

test('living shares survive an age nobody reaches', () => {
  const p = model({ retireAge: 80, endAge: 110, sex: 'M' }).points.at(-1);
  near(sum(shares({ ...p, alive: 0 }, 'real', true)), 1);
});

test('the median balance is of the cycles that still have money, in either dollars', () => {
  const m = model();
  const p = m.points[20];
  const left = m.cycles
    .map((c) => c.real[20])
    .filter((v) => v > 0)
    .sort((a, b) => a - b);
  const mid = left.length / 2;
  near(p.median.real, left.length % 2 ? left[Math.floor(mid)] : (left[mid - 1] + left[mid]) / 2);
  assert.ok(p.median.nominal > p.median.real);
  assert.equal(model({ spending: 400000 }).points.at(-1).median.real, null);
});

test('changing sex or table changes the odds the chart shows', () => {
  const at = (who) => shares(model({}, who).points[30], 'real').dead;
  assert.ok(at({ sex: 'M', health: 'average' }) > at({ sex: 'F', health: 'average' }));
  assert.ok(at({ sex: 'F', health: 'lessHealthy' }) > at({ sex: 'F', health: 'healthier' }));
});

test('rounded percentages still add to 100', () => {
  assert.deepEqual(roundShares([0.335, 0.335, 0.33]), [34, 33, 33]);
  assert.deepEqual(roundShares([0.414, 0.028, 0.558]), [41, 3, 56]);
});

test('money is short enough for a tooltip', () => {
  assert.equal(money(1_400_000), '$1.4M');
  assert.equal(money(850_400), '$850k');
  assert.equal(money(999_999), '$1M');
  assert.equal(money(950), '$950');
  assert.equal(money(0), '$0');
});

test('the sentence for an age says who passed away, who is broke and who has money', () => {
  const point = {
    age: 85,
    alive: 0.59,
    living: { real: { broke: 0.05, under1: 0.2, under2: 0.25, under5: 0.4, over5: 0.1 } },
    median: { real: 1_400_000 },
  };
  assert.equal(
    pointSentence(point, 'real', false),
    "At age 85: 41% passed away · 3% broke · 56% alive with money (median balance $1.4M in today's dollars)",
  );
  assert.equal(
    pointSentence(point, 'real', true),
    "At age 85, of those still alive: 5% broke · 95% with money (median balance $1.4M in today's dollars)",
  );
  const rare = {
    ...point,
    living: { real: { ...point.living.real, broke: 0.001, under1: 0.249 } },
  };
  assert.match(pointSentence(rare, 'real', false), /<1% broke/);
  const nearlyAll = {
    ...point,
    alive: 0.999,
    living: { real: { broke: 0, under1: 0, under2: 0, under5: 0, over5: 1 } },
  };
  assert.match(
    pointSentence(nearlyAll, 'real', false),
    /<1% passed away · 0% broke · >99% alive with money/,
  );
});

test('best, worst and median histories are picked and described', () => {
  const m = model({ spending: 55000 });
  const { best, worst, median, order } = rankCycles(m.cycles, 'real');
  assert.equal(order.length, m.cycles.length);
  assert.ok(m.cycles.every((c) => c.failedAge !== null || c.real.at(-1) <= best.real.at(-1)));
  assert.ok(m.cycles.every((c) => c.failedAge === null || c.failedAge >= worst.failedAge));
  assert.equal(median, order[Math.floor(order.length / 2)]);
  assert.equal(
    cycleSentence(worst, m, 'real'),
    `Retire in ${worst.startYear} → broke at ${worst.failedAge}`,
  );
  assert.match(cycleSentence(best, m, 'real'), /^Retire in \d{4} → \$[\d.]+[kM]? left at 100$/);
});

test('the data table has a row for every age and for every history', () => {
  const m = model();
  const outcomes = tableData(m, { view: 'outcomes', mode: 'real', hideDead: false });
  assert.equal(outcomes.rows.length, m.points.length);
  assert.equal(outcomes.columns.length, 8);
  const hidden = tableData(m, { view: 'outcomes', mode: 'real', hideDead: true });
  assert.ok(!hidden.columns.includes('Passed away'));
  const histories = tableData(m, { view: 'histories', mode: 'real' });
  assert.equal(histories.rows.length, m.cycles.length);
});

const opts = { width: 343, height: 280, mode: 'real', hideDead: false, dark: false };

test('the stacked chart is drawn at the given size with every band labelled', () => {
  const { svg } = stackedSvg(model(), opts);
  assert.match(svg, /viewBox="0 0 343 280" width="343" height="280"/);
  for (const b of BANDS) assert.ok(svg.includes(`>${b.label}</text>`), b.label);
  assert.ok(svg.includes('url(#retire-hatch)'));
  assert.doesNotMatch(svg, /var\(|class=|NaN/);
  assert.ok(!stackedSvg(model(), { ...opts, hideDead: true }).svg.includes('>Passed away</text>'));
});

test('band labels never overprint, however thin the bands are', () => {
  for (const over of [{}, { spending: 400000 }, { retireAge: 80, endAge: 110 }]) {
    const { svg } = stackedSvg(model(over), opts);
    const ys = [...svg.matchAll(/<text data-band="\w+" x="[\d.]+" y="([\d.]+)"/g)].map((m) =>
      Number(m[1]),
    );
    assert.equal(ys.length, 6);
    ys.sort((a, b) => a - b);
    for (let i = 1; i < ys.length; i++) assert.ok(ys[i] - ys[i - 1] >= 13, `${ys}`);
    assert.ok(ys[0] >= 8 && ys.at(-1) <= 280);
  }
});

test('the histories chart draws every cycle and names best, worst and median', () => {
  const m = model({ spending: 55000 });
  const { svg } = spaghettiSvg(m, opts);
  assert.equal(svg.match(/<path data-cycle/g).length, m.cycles.length);
  for (const name of ['Best', 'Worst', 'Median']) assert.match(svg, new RegExp(`>${name} \\d{4}<`));
  assert.doesNotMatch(svg, /var\(|class=|NaN/);
});

test('the image for download carries the title and the key inputs', () => {
  const { svg, width, height } = exportSvg(model(), {
    view: 'outcomes',
    mode: 'real',
    hideDead: false,
    title: 'Money lasted in 90% of histories',
    details: 'Savings $1M · <spending> $40k',
  });
  assert.ok(width >= 600 && height > 300);
  assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
  assert.ok(svg.includes('Money lasted in 90% of histories'));
  assert.ok(svg.includes('Savings $1M · &lt;spending&gt; $40k'));
});

test('the image for download is well-formed XML in both views, or it would not load', () => {
  const { DOMParser } = new JSDOM().window;
  for (const view of ['outcomes', 'histories']) {
    const { svg } = exportSvg(model({ spending: 55000 }), {
      view,
      mode: 'real',
      hideDead: false,
      title: 'A & B',
      details: 'x < y',
    });
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    assert.equal(doc.querySelector('parsererror')?.textContent, undefined, view);
  }
});

// The page itself, in jsdom.
const loader = fileURLToPath(new URL('../scripts/load-page.mjs', import.meta.url));
function check(body) {
  const dir = mkdtempSync(join(tmpdir(), 'fincalc-chart-'));
  try {
    const html = readFileSync(new URL('retire.html', site), 'utf8')
      .replace('src="menu.js"', `src="${new URL('menu.js', site).href}"`)
      .replace(
        '<script type="module" src="retire-app.js"></script>',
        `<script type="module" src="${new URL('retire-app.js', site).href}"></script><script type="module" src="check.mjs"></script>`,
      );
    // The page fetches its data from beside itself.
    const absolute = `const real = globalThis.fetch;
      window.fetch = globalThis.fetch = (u) => real(new URL(u, '${site.href}').href);`;
    writeFileSync(join(dir, 'data.mjs'), `${absolute}\nexport {};\n`);
    writeFileSync(
      join(dir, 'page.html'),
      html.replace(
        '<script type="module"',
        '<script type="module" src="data.mjs"></script><script type="module"',
      ),
    );
    writeFileSync(
      join(dir, 'check.mjs'),
      `import assert from 'node:assert/strict';
      const $ = (s) => document.querySelector(s);
      const $$ = (s) => [...document.querySelectorAll(s)];
      const byText = (s, t) => $$(s).find((e) => e.textContent.trim() === t);
      const key = (e, k) => e.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
      const settle = () => new Promise((r) => setTimeout(r, 120));
      ${body}\nexport {};\n`,
    );
    return spawnSync(process.execPath, [loader, join(dir, 'page.html')], {
      encoding: 'utf8',
      timeout: 60_000,
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const passes = (body) => {
  const run = check(body);
  assert.equal(run.status, 0, run.stderr);
};

test('the page shows the chart, outside the live result so updates are not read out whole', () => {
  passes(`
    assert.equal($('#retire-chart').hidden, false);
    assert.ok($('#retire-chart .retire-plot svg'));
    assert.ok(!$('#retire-chart').closest('[aria-live]'));
    assert.ok(byText('#retire-chart button', 'Download PNG'));
  `);
});

test('arrow keys on the chart move a crosshair and announce the age', () => {
  passes(`
    const plot = $('#retire-chart .retire-plot');
    assert.equal(plot.tabIndex, 0);
    key(plot, 'End');
    const live = $('#retire-chart [role=status]');
    assert.match(live.textContent, /^At age 100: /);
    assert.equal($('#retire-chart .retire-tip').hidden, false);
    key(plot, 'ArrowLeft');
    assert.match(live.textContent, /^At age 99: /);
    key(plot, 'Home');
    assert.match(live.textContent, /^At age 55: /);
    key(plot, 'Escape');
    assert.equal($('#retire-chart .retire-tip').hidden, true);
  `);
});

test('the toggles hide the passed away and switch dollars in step with the form', () => {
  passes(`
    const hide = byText('#retire-chart button', 'Hide passed away');
    hide.click();
    assert.equal(hide.getAttribute('aria-pressed'), 'true');
    assert.ok(!$('#retire-chart svg').textContent.includes('Passed away'));
    byText('#retire-chart button', 'Nominal $').click();
    await settle();
    assert.equal(byText('#retire-inputs button', 'Nominal dollars').getAttribute('aria-pressed'), 'true');
    byText('#retire-inputs button', "Today's dollars").click();
    await settle();
    assert.equal(byText('#retire-chart button', "Today's $").getAttribute('aria-pressed'), 'true');
  `);
});

test('switching sex or table updates the chart', () => {
  passes(`
    const plot = $('#retire-chart .retire-plot');
    const read = () => { key(plot, 'Escape'); key(plot, 'End'); key(plot, 'ArrowLeft'); for (let i = 0; i < 14; i++) key(plot, 'ArrowLeft'); return $('#retire-chart [role=status]').textContent; };
    const before = read();
    byText('#retire-inputs button', 'Male').click();
    await settle();
    const male = read();
    assert.notEqual(male, before);
    byText('#retire-inputs button', 'Less healthy').click();
    await settle();
    assert.notEqual(read(), male);
  `);
});

test('the tabs and the data table work', () => {
  passes(`
    const [outcomes, histories] = $$('#retire-chart [role=tab]');
    assert.equal(outcomes.getAttribute('aria-selected'), 'true');
    const details = $('#retire-chart details');
    details.open = true;
    details.dispatchEvent(new Event('toggle'));
    assert.equal($$('#retire-chart tbody tr').length, 46);
    outcomes.focus();
    key(outcomes, 'ArrowRight');
    assert.equal(histories.getAttribute('aria-selected'), 'true');
    assert.equal(document.activeElement, histories);
    assert.ok($$('#retire-chart tbody tr').length >= 100);
    assert.equal(byText('#retire-chart button', 'Hide passed away').hidden, true);
    const plot = $('#retire-chart .retire-plot');
    key(plot, 'Home');
    assert.match($('#retire-chart [role=status]').textContent, /^Retire in 1871 → /);
    key(plot, 'ArrowDown');
    assert.match($('#retire-chart [role=status]').textContent, /^Retire in 1872 → /);
  `);
});

test('a plan with no result hides the chart', () => {
  passes(`
    const end = $('#retire-endAge');
    end.value = '50';
    end.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    assert.equal($('#retire-chart').hidden, true);
  `);
});
