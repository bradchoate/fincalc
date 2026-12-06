// The numbers and words behind the retirement outcome chart, from the engine's
// result (retire.js) and the mortality odds (mortality.js). Pure, no DOM.

// Bottom to top of the stack.
export const BANDS = [
  { key: 'broke', label: 'Broke' },
  { key: 'under1', label: 'Below start' },
  { key: 'under2', label: '1–2× start' },
  { key: 'under5', label: '2–5× start' },
  { key: 'over5', label: '5×+ start' },
  { key: 'dead', label: 'Passed away' },
];

export const MODES = ['real', 'nominal'];
export const dollarsText = (mode) =>
  mode === 'real' ? "today's dollars" : 'future (nominal) dollars';

function medianOf(values) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

// result is simulate(inputs, market, { perCycle: true }) and combined is
// combine(result, mortality, who). Point k is the day you reach age
// retireAge + k: the first is retirement itself, and each later one is where
// the year before it ended.
export function chartModel(result, combined, inputs) {
  const cycles = result.perCycle.map((c) => ({
    startYear: c.startYear,
    failedAge: c.failedAge,
    real: [inputs.balance, ...c.rows.map((r) => r.realBalance)],
    nominal: [inputs.balance, ...c.rows.map((r) => r.balance)],
  }));
  const median = (mode, k) => medianOf(cycles.map((c) => c[mode][k]).filter((v) => v > 0));
  const start = { broke: 0, under1: 0, under2: 1, under5: 0, over5: 0 };
  const points = [
    {
      age: inputs.retireAge,
      alive: 1,
      living: { real: start, nominal: start },
      median: { real: inputs.balance, nominal: inputs.balance },
    },
    ...combined.years.map((y, t) => {
      const living = {};
      for (const mode of MODES)
        living[mode] = Object.fromEntries(
          Object.entries(result.years[t][mode]).map(([k, n]) => [k, n / result.cycles]),
        );
      return {
        age: y.age + 1,
        alive: 1 - y.real.dead,
        living,
        median: { real: median('real', t + 1), nominal: median('nominal', t + 1) },
      };
    }),
  ];
  return { points, cycles, succeeded: result.succeeded };
}

// The share of each band at one age. With hideDead, shares are of those still
// alive.
export function shares(point, mode, hideDead = false) {
  const living = point.living[mode];
  if (hideDead) return { ...living, dead: 0 };
  return {
    ...Object.fromEntries(Object.entries(living).map(([k, v]) => [k, v * point.alive])),
    dead: 1 - point.alive,
  };
}

// Whole percentages that still add up to 100 (largest remainder).
export function roundShares(values) {
  const exact = values.map((v) => v * 100);
  const out = exact.map((v) => Math.floor(v + 1e-9));
  let left = 100 - out.reduce((s, v) => s + v, 0);
  const order = exact
    .map((v, i) => [v - out[i], i])
    .sort((a, b) => b[0] - a[0] || a[1] - b[1])
    .map(([, i]) => i);
  for (const i of order) {
    if (left <= 0) break;
    out[i]++;
    left--;
  }
  return out;
}

// A share that is there but rounds to nothing must not read as none, and one that
// is not quite everything must not read as 100% beside a "<1%" for the rest.
const pctText = (share, rounded) => {
  if (share > 1e-9 && rounded === 0) return '<1%';
  if (share < 1 - 1e-9 && rounded === 100) return '>99%';
  return `${rounded}%`;
};

export function money(n) {
  const units = [
    [1e9, 'B'],
    [1e6, 'M'],
    [1e3, 'k'],
  ];
  for (const [size, suffix] of units) {
    // Anything that would round up to 1000 of the unit below moves up to this one.
    if (n < size * 0.9995) continue;
    const x = n / size;
    const digits = suffix === 'k' || x >= 100 ? 0 : 1;
    return `$${Number(x.toFixed(digits))}${suffix}`;
  }
  return `$${Math.round(n)}`;
}

export function pointSentence(point, mode, hideDead) {
  const s = shares(point, mode, hideDead);
  const withMoney = s.under1 + s.under2 + s.under5 + s.over5;
  const median =
    point.median[mode] === null
      ? ''
      : ` (median balance ${money(point.median[mode])} in ${dollarsText(mode)})`;
  if (hideDead) {
    const [broke, rich] = roundShares([s.broke, withMoney]);
    return `At age ${point.age}, of those still alive: ${pctText(s.broke, broke)} broke · ${pctText(withMoney, rich)} with money${median}`;
  }
  const [dead, broke, rich] = roundShares([s.dead, s.broke, withMoney]);
  return `At age ${point.age}: ${pctText(s.dead, dead)} passed away · ${pctText(s.broke, broke)} broke · ${pctText(withMoney, rich)} alive with money${median}`;
}

// Every history from worst to best: the ones that ran out come first, soonest
// first, then the rest by what was left.
export function rankCycles(cycles, mode) {
  const order = [...cycles].sort((a, b) => {
    const fa = a.failedAge ?? Infinity;
    const fb = b.failedAge ?? Infinity;
    if (fa !== fb) return fa - fb;
    return a[mode].at(-1) - b[mode].at(-1) || a.startYear - b.startYear;
  });
  return {
    order,
    worst: order[0],
    median: order[Math.floor(order.length / 2)],
    best: order.at(-1),
  };
}

const outcomeText = (cycle, model, mode) =>
  cycle.failedAge !== null
    ? `broke at ${cycle.failedAge}`
    : `${money(cycle[mode].at(-1))} left at ${model.points.at(-1).age}`;

export const cycleSentence = (cycle, model, mode) =>
  `Retire in ${cycle.startYear} → ${outcomeText(cycle, model, mode)}`;

// The chart as a table, for screen readers and anyone who wants the figures.
export function tableData(model, { view, mode, hideDead = false }) {
  if (view === 'histories') {
    return {
      caption: `Every historical cycle, in ${dollarsText(mode)}`,
      columns: ['Retire in', 'Outcome', `Balance at ${model.points.at(-1).age}`],
      rows: model.cycles.map((c) => [
        String(c.startYear),
        c.failedAge === null ? 'Money lasted' : `Broke at ${c.failedAge}`,
        money(c[mode].at(-1)),
      ]),
    };
  }
  const bands = BANDS.filter((b) => !(hideDead && b.key === 'dead'));
  return {
    caption: `Chance of each outcome by age${hideDead ? ', of those still alive' : ''}; balances in ${dollarsText(mode)}`,
    columns: ['Age', ...bands.map((b) => b.label), 'Median balance'],
    rows: model.points.map((p) => {
      const s = shares(p, mode, hideDead);
      const rounded = roundShares(bands.map((b) => s[b.key]));
      return [
        String(p.age),
        ...bands.map((b, i) => pctText(s[b.key], rounded[i])),
        p.median[mode] === null ? 'none left' : money(p.median[mode]),
      ];
    }),
  };
}
