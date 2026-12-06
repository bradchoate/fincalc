// Inputs for the retirement calculator: defaults, ranges, validation and the
// translation to what the engine in retire.js takes. Pure data and helpers (no
// DOM) so they can be tested under node. Percentages are whole numbers.

export const CORE = [
  {
    id: 'balance',
    label: 'Savings at retirement',
    kind: 'money',
    min: 0,
    max: 10000000,
    step: 10000,
    default: 1000000,
    hint: "What you will have invested on the day you retire, in today's dollars.",
  },
  {
    id: 'spending',
    label: 'Annual spending (after tax)',
    kind: 'money',
    min: 0,
    max: 500000,
    step: 1000,
    default: 30000,
    hint: 'What you want to spend each year, after taxes. Taxes on withdrawals are added on top using the tax rate below.',
  },
  {
    id: 'retireAge',
    label: 'Retirement age',
    kind: 'years',
    min: 30,
    max: 80,
    step: 1,
    default: 55,
    hint: 'The age you stop working and start living off your savings.',
  },
];

// Not stored: it is annual spending plus the tax on it, as a share of savings, so setting it sets spending.
// `max` limits what can be typed; the slider stops at `sliderMax`. `default` is set below, once
// the default plan can be built.
export const RATE = {
  id: 'rate',
  label: 'Withdrawal rate',
  kind: 'percent',
  min: 0,
  max: 100,
  sliderMax: 10,
  step: 0.1,
  hint: 'Your yearly spending, plus the tax taken on it, as a share of your savings. Moving it changes your annual spending. 4% is a common rule of thumb.',
};

export const ADVANCED = [
  {
    id: 'endAge',
    label: 'Plan to age',
    kind: 'years',
    min: 50,
    max: 110,
    step: 1,
    default: 100,
    hint: 'How long the money has to last. Planning past your life expectancy leaves a safety margin.',
  },
  {
    id: 'taxRate',
    label: 'Average tax rate',
    kind: 'percent',
    min: 0,
    max: 60,
    step: 0.5,
    default: 15,
    hint: 'Use your average tax rate, not your marginal rate: the share of your total withdrawals that goes to tax.',
  },
  {
    id: 'fee',
    label: 'Investment fees (per year)',
    kind: 'percent',
    min: 0,
    max: 3,
    step: 0.05,
    default: 0.1,
    hint: 'Yearly fund and advisor fees as a share of your portfolio. Low-cost index funds charge about 0.05-0.2%.',
  },
  {
    id: 'flexCut',
    label: 'Cut spending by',
    kind: 'percent',
    min: 0,
    max: 50,
    step: 1,
    default: 0,
    hint: 'If the market falls, how much you are willing to trim spending. 0% means you never cut.',
  },
  {
    id: 'flexThreshold',
    label: '... when the portfolio falls below',
    kind: 'percent',
    min: 10,
    max: 100,
    step: 5,
    default: 80,
    hint: "Spending is cut while your portfolio is worth less than this share of its starting value, in today's dollars.",
  },
];

export const SEXES = [
  { value: 'F', label: 'Female' },
  { value: 'M', label: 'Male' },
];

export const HEALTH = [
  { value: 'average', label: 'Average' },
  { value: 'healthier', label: 'Healthier' },
  { value: 'lessHealthy', label: 'Less healthy' },
];

export const MIXES = [
  { id: 'aggressive', label: 'Aggressive', stocks: 90, bonds: 10, cash: 0 },
  { id: 'balanced', label: 'Balanced', stocks: 60, bonds: 40, cash: 0 },
  { id: 'conservative', label: 'Conservative', stocks: 40, bonds: 60, cash: 0 },
];

export const LABELS = [
  'Social Security',
  'Pension',
  'Part-time work',
  'Rental',
  'Healthcare',
  "Kids' college",
  'Custom',
];

export const MAX_ROWS = 12;

export function defaults() {
  const v = { sex: 'F', health: 'average', stocks: 60, bonds: 40, cash: 0, real: true, extras: [] };
  for (const f of [...CORE, ...ADVANCED]) v[f.id] = f.default;
  return v;
}

export function newRow(type, label = 'Custom') {
  const income = type === 'income';
  return {
    type,
    label,
    amount: income ? 20000 : 10000,
    fromAge: income ? 67 : 55,
    toAge: null, // null = for life
    inflation: true,
  };
}

// Spending is after tax, so the portfolio pays it grossed up, as the engine does.
const taxGross = (v) => 1 / (1 - Math.min(Math.max(Number(v.taxRate) || 0, 0), 99) / 100);

// withdrawal rate as a percentage, or null when there are no savings.
export function withdrawalRate(v) {
  return v.balance > 0 ? ((v.spending * taxGross(v)) / v.balance) * 100 : null;
}

export function setWithdrawalRate(v, rate) {
  if (!(v.balance > 0)) return v;
  const field = CORE.find((f) => f.id === 'spending');
  return { ...v, spending: clampField(field, Math.round((v.balance * rate) / 100 / taxGross(v))) };
}

// A cleared rate box goes back to the default plan's rate.
RATE.default = withdrawalRate(defaults());

export function rateTone(rate) {
  if (rate === null) return 'none';
  return rate <= 3.5 ? 'good' : rate <= 5 ? 'warn' : 'bad';
}

// Clamps a typed value to a field's range; anything that is not a number
// becomes the field's default.
export function clampField(f, value) {
  const n = Number(value);
  if (value === '' || value === null || !Number.isFinite(n)) return f.default;
  return Math.min(f.max, Math.max(f.min, n));
}

// Keeps stocks + bonds + cash at 100: stocks and cash are the two the user
// moves, bonds take up the rest.
export function setMix(v, { stocks = v.stocks, cash = v.cash }) {
  const s = Math.round(Math.min(100, Math.max(0, stocks)));
  const c = Math.round(Math.min(100 - s, Math.max(0, cash)));
  return { ...v, stocks: s, cash: c, bonds: 100 - s - c };
}

export function activeMix(v) {
  return (
    MIXES.find((m) => m.stocks === v.stocks && m.bonds === v.bonds && m.cash === v.cash)?.id ?? null
  );
}

// A hint for one income / expense row, or '' when it is fine.
export function rowProblem(row, v) {
  if (!(row.amount >= 0)) return 'Enter an amount of zero or more.';
  if (row.toAge !== null && row.toAge <= row.fromAge)
    return 'The end age must be after the start age.';
  if (row.fromAge >= v.endAge)
    return `Starts at or after the age you plan to (${v.endAge}), so it has no effect.`;
  return '';
}

// Problems with the whole plan, as { field, message } for the page to show.
export function problems(v) {
  const out = [];
  if (v.endAge <= v.retireAge)
    out.push({ field: 'endAge', message: 'Plan to an age after your retirement age.' });
  if (!(v.balance > 0))
    out.push({ field: 'balance', message: 'Enter some savings to see a result.' });
  v.extras.forEach((row, i) => {
    const message = rowProblem(row, v);
    if (message) out.push({ field: `row${i}`, message });
  });
  return out;
}

// The engine's inputs, or null while the plan has a problem. Rows with a
// problem are skipped (the page shows their hint).
export function toEngine(v) {
  if (v.endAge <= v.retireAge || !(v.balance > 0)) return null;
  const extras = v.extras
    .filter((row) => !rowProblem(row, v))
    .map((row) => ({
      amount: row.type === 'income' ? row.amount : -row.amount,
      fromAge: row.fromAge,
      toAge: row.toAge === null ? v.endAge : row.toAge,
      inflationAdjusted: row.inflation,
    }));
  return {
    balance: v.balance,
    spending: v.spending,
    retireAge: v.retireAge,
    endAge: v.endAge,
    stocks: v.stocks,
    bonds: v.bonds,
    cash: v.cash,
    taxRate: v.taxRate,
    fee: v.fee,
    extras,
    flex: v.flexCut > 0 ? { threshold: v.flexThreshold, cut: v.flexCut } : null,
  };
}

// Reads stored or linked state, keeping only what is valid; the rest is default.
export function restore(raw) {
  const v = defaults();
  if (!raw || typeof raw !== 'object') return v;
  for (const f of [...CORE, ...ADVANCED]) if (f.id in raw) v[f.id] = clampField(f, raw[f.id]);
  if (SEXES.some((s) => s.value === raw.sex)) v.sex = raw.sex;
  if (HEALTH.some((h) => h.value === raw.health)) v.health = raw.health;
  if (typeof raw.real === 'boolean') v.real = raw.real;
  const share = (id) => clampField({ min: 0, max: 100, default: v[id] }, raw[id] ?? v[id]);
  const mix = setMix(v, { stocks: share('stocks'), cash: share('cash') });
  Object.assign(v, { stocks: mix.stocks, bonds: mix.bonds, cash: mix.cash });
  if (Array.isArray(raw.extras))
    v.extras = raw.extras.slice(0, MAX_ROWS).map((r) => ({
      type: r?.type === 'expense' ? 'expense' : 'income',
      label: typeof r?.label === 'string' ? r.label.slice(0, 40) : 'Custom',
      amount: Number.isFinite(Number(r?.amount)) ? Math.max(0, Number(r.amount)) : 0,
      fromAge: Number.isFinite(Number(r?.fromAge)) ? Number(r.fromAge) : 67,
      toAge: r?.toAge === null || !Number.isFinite(Number(r?.toAge)) ? null : Number(r.toAge),
      inflation: r?.inflation !== false,
    }));
  return v;
}
