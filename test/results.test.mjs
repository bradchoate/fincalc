import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildResults,
  cardHtml,
  cardText,
  chartDescription,
  chartHtml,
  costSummaryHtml,
  formatMoney,
  hoverPoints,
  lineChartSvg,
  sensitivityHtml,
  tableHtml,
} from '../site/results.js';
import { defaultValues } from '../site/inputs.js';

test('formats money without cents and without negative zero', () => {
  assert.equal(formatMoney(1234.6), '$1,235');
  assert.equal(formatMoney(-0.2), '$0');
  assert.equal(formatMoney(-5000), '-$5,000');
});

test('builds the six sections with a table row per year', () => {
  const v = defaultValues();
  const { sections } = buildResults(v);
  assert.deepEqual(
    sections.map((s) => s.id),
    ['net-worth', 'cash-flow', 'investable-cash', 'cash-needed', 'pure-net-worth', 'equal-cash'],
  );
  assert.equal(sections[0].rows.length, v.horizon + 1);
  assert.equal(sections[1].rows.length, v.horizon);
  for (const s of sections) for (const r of s.rows) assert.equal(r.length, s.columns.length);
});

test('the net worth summary and marker call out the breakeven year', () => {
  const { breakevenYear, sections } = buildResults(defaultValues());
  const nw = sections[0];
  assert.equal(nw.markerX, breakevenYear);
  if (breakevenYear == null) assert.match(nw.summary, /does not catch up/);
  else assert.ok(nw.summary.includes(`year ${breakevenYear}`));
});

test('charts are SVG with one path per series; tables escape text', () => {
  const nw = buildResults(defaultValues()).sections[0];
  const svg = lineChartSvg(nw);
  assert.ok(svg.startsWith('<svg'));
  // each series is drawn solid, with its final (net-of-sale) segment dashed
  assert.equal(svg.match(/<path /g).length, nw.series.length * 2);
  assert.equal(lineChartSvg({ title: 't', series: [], markerX: null }), '');
  const html = tableHtml({ title: 'A<b>', columns: ['Year'], rows: [['1']] });
  assert.ok(html.includes('A&lt;b&gt;'));
});

test('hover points snap to each year and reuse the table cells', () => {
  const { sections } = buildResults(defaultValues());
  for (const s of sections) {
    const pts = hoverPoints(s);
    assert.equal(pts.length, s.rows.length);
    assert.equal(pts[0].year, Number(s.rows[0][0]));
    assert.equal(pts[0].items.length, s.series.length);
    assert.equal(pts[0].items[0].value, s.rows[0][s.tipCols[0]]);
  }
  const [nw, cf, inc] = sections;
  assert.equal(hoverPoints(nw)[3].extra.label, 'Sell minus stay');
  assert.equal(hoverPoints(nw)[3].extra.value, nw.rows[3][4]);
  assert.equal(hoverPoints(cf)[0].extra, null);
  assert.equal(hoverPoints(inc)[0].items[0].value, inc.rows[0][3]);
  assert.equal(hoverPoints({ series: [] }).length, 0);
});

test('card and chart markup carry the values, escaped, with a ring per series', () => {
  const nw = buildResults(defaultValues()).sections[0];
  const p = hoverPoints(nw)[2];
  assert.match(cardHtml(p), /Year 2/);
  assert.ok(cardHtml(p).includes(p.items[0].value));
  assert.match(cardText(p), /^Year 2: Stay \(equity after sale\) /);
  const html = chartHtml(nw);
  assert.match(html, /tabindex="0"/);
  assert.equal(html.match(/class="ring"/g).length, nw.series.length);
  assert.equal(chartHtml({ title: 't', series: [], markerX: null }), '');
});

test("today's dollars option shrinks future amounts and is labelled", () => {
  const v = { ...defaultValues(), horizon: 10 };
  const nominal = buildResults(v);
  const real = buildResults({ ...v, todaysDollars: 'real', inflation: 3 });
  assert.equal(real.breakevenYear, nominal.breakevenYear);
  assert.equal(real.sections[0].rows[0][1], nominal.sections[0].rows[0][1]);
  assert.notEqual(real.sections[0].rows[10][1], nominal.sections[0].rows[10][1]);
  assert.ok(real.sections.every((s) => s.summary.includes("today's dollars")));
  assert.ok(nominal.sections.every((s) => !s.summary.includes("today's dollars")));
});

test('builds a sensitivity list that renders as escaped HTML', () => {
  const { sensitivity } = buildResults(defaultValues());
  assert.equal(sensitivity.length, 8);
  const html = sensitivityHtml(sensitivity);
  assert.match(html, /id="sensitivity"/);
  assert.equal((html.match(/<li>/g) ?? []).length, 8);
  assert.match(html, /Downsizing vs\. staying/);
});

test('the net worth summary always gives the gap at the horizon and the closest year', () => {
  const lag = { ...defaultValues(), investmentGrowth: 0, appreciation: 8 };
  const { breakevenYear, sections } = buildResults(lag);
  assert.equal(breakevenYear, null);
  const text = sections[0].summary;
  assert.match(text, /does not catch up/);
  assert.match(text, /behind staying/);
  assert.match(text, /narrowing|widening/);
  const win = buildResults({ ...defaultValues(), investmentGrowth: 12, appreciation: 0 });
  assert.ok(win.breakevenYear != null);
  assert.match(win.sections[0].summary, /by year \d+ it is [^ ]+ ahead of staying/);
});

test('the cost summary lists each category for the three paths and the gaps against staying', () => {
  const v = defaultValues();
  const { costSummary } = buildResults(v);
  assert.deepEqual(costSummary.rows.map((r) => r[0]).slice(0, 4), [
    'Initial costs',
    'Recurring costs',
    'Opportunity costs',
    'Total costs',
  ]);
  for (const r of costSummary.rows) assert.equal(r.length, 4);
  assert.equal(costSummary.rows[0][1], '$0');
  const total = costSummary.rows.find((r) => /^Total cash you must supply/.test(r[0]));
  assert.ok(total);
  const cents = (t) => Number(t.replace(/[^0-9.-]/g, ''));
  assert.ok(cents(total[1]) > cents(total[3]));
  assert.equal(costSummary.headlines.length, 5);
  assert.match(costSummary.headlines[0], /ahead of staying|behind staying/);
  assert.match(costSummary.headlines[2], /year 1 and .* in year \d+/);
  assert.match(costSummaryHtml(costSummary), /<th scope="row">Initial costs<\/th>/);
});

test("the cost summary is absent with no years and noted in today's dollars", () => {
  assert.equal(buildResults({ ...defaultValues(), horizon: 0 }).costSummary, null);
  assert.equal(costSummaryHtml(null), '');
  assert.match(
    buildResults({ ...defaultValues(), todaysDollars: 'real' }).costSummary.note,
    /today's dollars/,
  );
});

test('every chart axis rescales to the visible data when the horizon shrinks', () => {
  const axisLabels = (h) =>
    buildResults({ ...defaultValues(), horizon: h }).sections.map((s) => {
      const svg = lineChartSvg(s);
      const peak = Math.max(...s.series.flatMap((x) => x.points.map((p) => p.y)));
      const top = s.axisFormat(peak * s.headroom);
      return { svg, peak, top, xs: Math.max(...s.series.flatMap((x) => x.points.map((p) => p.x))) };
    });
  const long = axisLabels(25);
  const short = axisLabels(10);
  short.forEach((s, i) => {
    assert.ok(s.peak < long[i].peak);
    assert.notEqual(s.svg, long[i].svg);
    assert.ok(s.svg.includes(`Year ${s.xs}`));
    assert.ok(s.svg.includes(s.top), 'top y-axis label is the 10-year maximum');
    assert.ok(!s.svg.includes(long[i].top), 'old 25-year maximum is gone');
  });
});

test('each chart carries a text equivalent with every line and a pointer to its table', () => {
  const nw = buildResults(defaultValues()).sections[0];
  const html = chartHtml(nw);
  assert.match(html, /aria-describedby="chart-desc-net-worth"/);
  const text = chartDescription(nw);
  for (const s of nw.series) assert.ok(text.includes(s.label), s.label);
  assert.match(text, /starts at .* ends at .* highest .* lowest/);
  assert.match(text, /table below/);
});

test('the shortfall notice states the amount and labels the investable cash section', () => {
  const v = {
    ...defaultValues(),
    horizon: 5,
    homeValue: 5500000,
    sellingCostsPct: 0,
    costBasis: 5500000,
    mortgageBalance: 2443000,
    newHomePrice: 3000000,
    newMortgageAmount: 0,
    movingCosts: 20000,
  };
  const r = buildResults(v);
  assert.match(
    r.shortfallNotice,
    /^Shortfall of \$23,000 — increase the new mortgage, or it will be drawn from other savings\.$/,
  );
  assert.ok(r.sections[2].summary.includes(r.shortfallNotice));
  assert.match(r.sections[2].series[1].name ?? r.sections[2].series[1].label, /shortfall/);
  const none = buildResults({ ...v, newHomePrice: 100000 });
  assert.equal(none.shortfallNotice, '');
});

test('the downsize waterfall adds up to the amount invested at year 0', async () => {
  const { downsizeWaterfall, downsizeWaterfallHtml } = await import('../site/results.js');
  const { project } = await import('../site/engine.js');
  const v = { ...defaultValues(), newMortgageAmount: 50000, movingCosts: 5000 };
  const w = downsizeWaterfall(v);
  const at = w.steps.findIndex((x) => x.label === 'Net proceeds');
  const first = w.steps.slice(0, at).reduce((t, x) => t + x.amount, 0);
  const rest = w.steps.slice(at + 1).reduce((t, x) => t + x.amount, 0);
  assert.ok(Math.abs(first - w.steps[at].amount) < 1e-6);
  assert.ok(Math.abs(w.steps[at].amount + rest - w.invested) < 1e-6);
  assert.equal(w.invested, project(v).rows[0].downsizeInvestmentCapital);
  assert.equal(w.shortfall, false);
  assert.match(downsizeWaterfallHtml(w), /Amount invested at year 0/);
});

test('the downsize waterfall reports a shortfall when the proceeds do not cover the new home', async () => {
  const { downsizeWaterfall, downsizeWaterfallHtml } = await import('../site/results.js');
  const w = downsizeWaterfall({ ...defaultValues(), newHomePrice: 900000 });
  assert.equal(w.shortfall, true);
  const html = downsizeWaterfallHtml(w);
  assert.match(html, /Shortfall drawn from investments/);
  assert.match(html, /Amount invested at year 0<\/th><td>\u2212\$/);
});

test('the downsize waterfall leaves out the purchase when the proceeds are not used to buy the new home', async () => {
  const { downsizeWaterfall } = await import('../site/results.js');
  const v = { ...defaultValues(), useProceeds: 0 };
  const w = downsizeWaterfall(v);
  assert.equal(
    w.steps.some((s) => s.label === 'New home price'),
    false,
  );
  assert.equal(w.invested, w.steps.find((s) => s.label === 'Net proceeds').amount - v.movingCosts);
});

test('unchecked proceeds mode: summaries say the outside money is left out, checked mode does not', async () => {
  const { buildResults } = await import('../site/results.js');
  const off = buildResults({ ...defaultValues(), useProceeds: 0 });
  assert.match(off.sections[0].summary, /outside this model/);
  assert.match(off.costSummary.note, /outside this model/);
  const on = buildResults({ ...defaultValues(), useProceeds: 1 });
  assert.doesNotMatch(on.sections[0].summary, /outside this model/);
  assert.doesNotMatch(on.costSummary.note, /outside this model/);
  const capped = buildResults({
    ...defaultValues(),
    useProceeds: 1,
    proceedsMode: 'amount',
    proceedsAmount: 1000,
  });
  assert.match(capped.sections[0].summary, /outside this model/);
});

test('the proceeds setting reaches the year-0 numbers, tables and verdict', () => {
  const base = { ...defaultValues(), newHomePrice: 300000, newMortgageAmount: 0 };
  const on = buildResults({ ...base, useProceeds: 1 });
  const off = buildResults({ ...base, useProceeds: 0 });
  const cell = (r, section, row, col) => r.sections.find((s) => s.id === section).rows[row][col];
  // Unchecked: the full net proceeds are invested, so starting capital is higher,
  // while year-0 net worth stays level because the outside money is left out.
  assert.equal(cell(on, 'net-worth', 0, 3), cell(off, 'net-worth', 0, 3));
  assert.notEqual(on.sections[2].rows[0][7], off.sections[2].rows[0][7]);
  assert.match(off.sections[0].summary, /outside this model/);
  assert.doesNotMatch(on.sections[0].summary, /outside this model/);
  assert.match(off.costSummary.headlines[1], /staying\./);
});

test('the investable cash table shows the rent, how much of it the withdrawals cover and the top-up', () => {
  const v = {
    ...defaultValues(),
    horizon: 3,
    rent: 12000,
    rentGrowth: 0,
    rentersInsurance: 0,
    withdrawalTaxRate: 0,
  };
  const { sections } = buildResults(v);
  const sec = sections[2];
  const col = (name) => sec.columns.indexOf(name);
  assert.ok(
    col('Rent (per month)') > 0 && col('Rent covered') > 0 && col('Out of pocket (per month)') > 0,
  );
  const row = sec.rows[0];
  const income = Number(row[col('Income (per month)')].replace(/[^0-9.-]/g, ''));
  const covered = Math.round((income / 12000) * 100);
  assert.equal(
    row[col('Rent covered')],
    covered < 100 ? `${covered}% (under 100%)` : `${covered}%`,
  );
  const top = Number(row[col('Out of pocket (per month)')].replace(/[^0-9.-]/g, ''));
  assert.ok(Math.abs(top - Math.max(0, 12000 - income)) <= 1);
  const rich = buildResults({ ...v, rent: 100 }).sections[2];
  assert.equal(rich.rows[0][col('Out of pocket (per month)')], '$0');
  assert.ok(!rich.rows[0][col('Rent covered')].includes('under'));
});

test('negative withdrawal income counts as zero in the rent coverage and top-up', () => {
  const sec = buildResults({ ...defaultValues(), horizon: 5, rent: 12000 }).sections[2];
  const col = (name) => sec.columns.indexOf(name);
  const neg = sec.rows.filter((r) => r[col('Income (per month)')].includes('-'));
  assert.ok(neg.length > 0);
  for (const r of neg) {
    assert.equal(r[col('Rent covered')], '0% (under 100%)');
    assert.equal(r[col('Out of pocket (per month)')], r[col('Rent (per month)')]);
  }
});

test('the headline strip shows both break-even years and the final net worth of the three paths', async () => {
  const { headlineHtml } = await import('../site/results.js');
  const { headline } = buildResults(defaultValues());
  const html = headlineHtml(headline);
  assert.match(html, /Sell pulls ahead/);
  assert.match(html, /Downsize pulls ahead/);
  assert.ok(html.includes(`year ${defaultValues().horizon}`));
  assert.ok(html.includes(formatMoney(headline.sell)));
  assert.match(headlineHtml({ ...headline, breakevenYear: null }), /Not within horizon/);
});

test('changedInputs lists only inputs that differ from the defaults, plus repairs', async () => {
  const { changedInputs } = await import('../site/results.js');
  const { FIELDS } = await import('../site/inputs.js');
  const defaults = defaultValues();
  assert.deepEqual(changedInputs({ ...defaults, repairs: [] }, FIELDS, defaults), []);
  const list = changedInputs(
    { ...defaults, homeValue: 123, repairs: [{ year: 3, amount: 5000 }] },
    FIELDS,
    defaults,
  );
  assert.equal(list.length, 2);
  assert.deepEqual(list[0], [FIELDS.find((f) => f.id === 'homeValue').label, '123']);
  assert.deepEqual(list[1], ['Major repair', 'year 3, $5,000']);
});

test('cash-needed section and cost-summary rows surface the out-of-pocket cash', () => {
  const v = defaultValues();
  const { sections, costSummary } = buildResults(v);
  const s = sections[3];
  assert.equal(s.id, 'cash-needed');
  assert.equal(s.rows.length, v.horizon);
  assert.equal(s.series.length, 3);
  assert.equal(s.columns.length, 6);
  assert.ok(s.rows.every((r) => r.length === 6));
  const labels = costSummary.rows.map((r) => r[0]);
  assert.ok(labels.includes('Monthly cash you must supply (year 1)'));
  assert.equal(costSummary.rows.find((r) => r[0].endsWith('(year 1)'))[1], s.rows[0][1]);
});

test('the no-mortgage notice names the carrying-cost-only cash need when the new mortgage is zero', () => {
  const v = { ...defaultValues(), horizon: 5, newMortgageAmount: 0 };
  const r = buildResults(v);
  assert.match(
    r.noMortgageNotice,
    /^No mortgage payment on the new home: monthly cash you must supply in year 1 is its carrying costs only, \$[\d,]+ a month, or \$[\d,]+ after withdrawals, against \$[\d,]+ to stay\./,
  );
  assert.ok(r.sections[3].summary.includes(r.noMortgageNotice));
  const loan = buildResults({ ...v, newMortgageAmount: 100000 });
  assert.equal(loan.noMortgageNotice, '');
});

test('with downsizeUnavailable every downsize figure is blanked and stay/sell are unchanged', () => {
  const v = defaultValues();
  const full = buildResults(v);
  const r = buildResults(v, { downsizeUnavailable: true });
  assert.equal(r.sections.length, full.sections.length);
  for (const [i, s] of r.sections.entries()) {
    assert.ok(s.summary.startsWith('Downsizing is unavailable'));
    assert.ok(s.series.every((x) => !/downsiz/i.test(x.label)));
    s.columns.forEach((c, k) => {
      for (const row of s.rows) {
        if (/downsiz/i.test(c)) assert.equal(row[k], '—');
        else assert.equal(row[k], full.sections[i].rows[s.rows.indexOf(row)][k]);
      }
    });
    assert.doesNotThrow(() => hoverPoints(s));
  }
  assert.ok(r.sensitivity.every((l) => l.path !== 'downsize'));
  assert.ok(!sensitivityHtml(r.sensitivity).includes('Downsizing vs. staying'));
  assert.ok(r.costSummary.rows.every((row) => row[3] === '—'));
  assert.ok(!costSummaryHtml(r.costSummary).includes('Downsizing ends'));
  for (const x of r.costSummary.extras) {
    const k = x.columns.findIndex((c) => /downsiz/i.test(c));
    assert.ok(x.rows.every((row) => row[k] === '—'));
    assert.ok(!/shortfall/i.test(x.note));
  }
  assert.equal(r.shortfallNotice, '');
});

test('the no-mortgage notice states a negative starting balance instead of saying nothing is invested', async () => {
  const { noMortgageNotice } = await import('../site/results.js');
  const v = { newMortgageAmount: 0 };
  const first = {
    monthlyDownsizeCost: 1,
    monthlyDownsizeOutOfPocket: 1,
    monthlyStayOutOfPocket: 1,
    monthlyDownsizeInvestmentIncome: 0,
  };
  assert.match(
    noMortgageNotice(v, first, { invested: -42250 }),
    /Invested capital starts at \u2212\$42,250, drawn from other savings/,
  );
  assert.match(noMortgageNotice(v, first, { invested: 0 }), /Nothing is left invested/);
});

test('unchecked proceeds mode: summaries reconcile year-0 Downsize net worth with the outside funds', () => {
  const r = buildResults({
    ...defaultValues(),
    newHomePrice: 300000,
    newMortgageAmount: 0,
    useProceeds: 0,
  });
  for (const id of ['net-worth', 'equal-cash', 'pure-net-worth']) {
    const sec = r.sections.find((x) => x.id === id);
    assert.match(sec.summary, /At year 0, Downsize net worth is .* paid from outside funds/);
  }
});

test('the final year is presented as a net-of-sale point with a terminal adjustment', () => {
  const { sections } = buildResults(defaultValues());
  for (const id of ['net-worth', 'equal-cash', 'pure-net-worth']) {
    const sec = sections.find((s) => s.id === id);
    const last = sec.series[0].points[sec.series[0].points.length - 1].x;
    assert.equal(sec.terminalX, last);
    assert.equal(sec.footRows.length, 4);
    assert.match(sec.footRows[3][0], /total charge/);
    for (const r of sec.footRows) assert.equal(r.length, sec.columns.length);
    assert.match(tableHtml(sec), /Terminal sale: capital-gains tax/);
    assert.match(lineChartSvg(sec), /terminal-segment/);
    assert.match(lineChartSvg(sec), /net of sale costs and tax if sold at horizon/);
    assert.match(sec.summary, /terminal sale adjustment/);
  }
  const cash = sections.find((s) => s.id === 'cash-flow');
  assert.equal(cash.terminalX, undefined);
  assert.doesNotMatch(lineChartSvg(cash), /terminal-segment/);
});

test('the terminal charge is the gap between the held and the sold final value', () => {
  const { sections } = buildResults(defaultValues());
  const nw = sections[0];
  const before = Number(nw.footRows[0][1].replace(/[^0-9.-]/g, ''));
  const after = Number(nw.rows[nw.rows.length - 1][1].replace(/[^0-9.-]/g, ''));
  const charge = Number(nw.footRows[3][1].replace(/[^0-9.-]/g, ''));
  assert.ok(Math.abs(before + charge - after) <= 1);
});

test('the cost summary breaks out the cash deployed at sale and purchase and the opportunity components', () => {
  const v = { ...defaultValues(), newHomePrice: 3000000, newMortgageAmount: 0 };
  const { costSummary } = buildResults(v);
  const [deploy, opp] = costSummary.extras;
  const cell = (rows, label, col) => rows.find((r) => r[0].startsWith(label))[col];
  assert.equal(cell(deploy.rows, 'New home price', 2), '−$3,000,000');
  assert.match(cell(deploy.rows, 'Cash used to buy the new home', 2), /^−\$3,0/);
  assert.equal(cell(deploy.rows, 'New home price', 1), '—');
  assert.match(cell(deploy.rows, 'Invested at year 0', 2), /\$/);
  const cents = (t) => Number(t.replace(/[^0-9.]/g, ''));
  for (const col of [1, 2, 3]) {
    const parts = opp.rows
      .slice(0, -1)
      .reduce(
        (t, r) => t + (r[col] === '—' ? 0 : (r[col].startsWith('−') ? -1 : 1) * cents(r[col])),
        0,
      );
    const total = opp.rows[opp.rows.length - 1][col];
    assert.ok(
      Math.abs(parts - (total.startsWith('−') ? -1 : 1) * cents(total)) <= 3,
      `column ${col}`,
    );
  }
  assert.match(costSummary.headlines[4], /uses \$3,0\d\d,\d{3} of cash to buy the new home/);
  assert.match(costSummaryHtml(costSummary), /Cash deployed at sale and purchase/);
  assert.match(costSummary.headlines[2], /monthly cash you must supply/);
});

test('no downsize figure leaks into any summary when downsizing is unavailable', () => {
  const v = {
    ...defaultValues(),
    homeValue: 5500000,
    newHomePrice: 3000000,
    newMortgageAmount: 500000,
    newMortgageTerm: 0,
  };
  const r = buildResults(v, { downsizeUnavailable: true });
  for (const s of r.sections) {
    const body = s.summary.replace(
      /^Downsizing is unavailable until its inputs are valid\.\s*/,
      '',
    );
    assert.doesNotMatch(body, /downsiz/i, s.id);
    assert.doesNotMatch(body, /\.[A-Z]/, `${s.id}: sentences run together`);
    for (const row of s.footRows ?? []) {
      s.columns.forEach((c, k) => {
        if (/downsiz/i.test(c)) assert.equal(row[k], '—');
      });
    }
  }
});

test('no year-0 reconciliation or outside-funds text appears when downsizing is unavailable', () => {
  const v = { ...defaultValues(), newHomePrice: 300000, newMortgageAmount: 0, useProceeds: 0 };
  const r = buildResults(v, { downsizeUnavailable: true });
  for (const s of r.sections) {
    assert.doesNotMatch(s.summary, /At year 0|outside funds|outside this model/, s.id);
  }
});

test('with downsizeUnavailable, no-mortgage and unchecked proceeds, no summary or note carries downsize text', () => {
  const v = { ...defaultValues(), newMortgageAmount: 0, newMortgageTerm: 0, useProceeds: 0 };
  const r = buildResults(v, { downsizeUnavailable: true });
  const texts = [...r.sections.map((s) => s.summary), r.costSummary.note, r.noMortgageNotice];
  for (const t of texts) {
    assert.doesNotMatch(
      t,
      /Downsize net (worth|proceeds)|outside funds|No mortgage payment|stays invested after the purchase/i,
    );
  }
});

test('chart series use the red / near-black / grey palette and only the second line is dashed', () => {
  const css = readFileSync(new URL('../site/styles.css', import.meta.url), 'utf8');
  const body = css.slice(css.indexOf('Site-wide look'));
  assert.match(body, /--series-1: #96151d/);
  assert.match(body, /--series-2: #2b2b2b/);
  assert.match(body, /--series-3: #8a8d91/);
  const mk = (label, y) => ({
    label,
    points: [
      { x: 0, y: 0 },
      { x: 10, y },
    ],
  });
  const svg = lineChartSvg({
    title: 't',
    markerX: null,
    series: [mk('A', 100), mk('B', 99), mk('C', 98)],
  });
  assert.equal((svg.match(/stroke-dasharray="6 4"/g) || []).length, 1);
  assert.match(svg, /stroke:var\(--series-1\)/);
  assert.match(svg, /stroke:var\(--series-3\)/);
});

test('line-end labels stay at least 14px apart when the lines end close together', () => {
  const mk = (label, y) => ({
    label,
    points: [
      { x: 0, y: 0 },
      { x: 10, y },
    ],
  });
  const svg = lineChartSvg({
    title: 't',
    markerX: null,
    series: [mk('A', 100), mk('B', 99), mk('C', 98)],
  });
  const ys = [
    ...svg.matchAll(
      /<text x="[\d.]+" y="([\d.]+)" text-anchor="end" font-size="12" style="fill:var\(--series-\d\)"/g,
    ),
  ]
    .map((m) => Number(m[1]))
    .sort((a, b) => a - b);
  assert.equal(ys.length, 3);
  assert.ok(ys[1] - ys[0] >= 13.9 && ys[2] - ys[1] >= 13.9, ys.join(','));
});

test('every chart leaves headroom above its top line and shortens axis amounts', () => {
  const values = { ...defaultValues(), homeValue: 5_000_000 };
  for (const s of buildResults(values).sections) {
    assert.ok(s.headroom > 1);
    assert.match(s.axisFormat(2_500_000), /^\$2\.5M$/);
    assert.ok(!lineChartSvg(s).includes('$2,'), 'no full-length amounts on the axis');
  }
});
