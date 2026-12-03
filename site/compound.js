// Model and input definitions for the compound interest calculator. Pure (no DOM) so it runs
// under node; compound-app.js owns the page.
export const COMPOUND_INPUTS_KEY = 'fincalc.compound';
export const MAX_YEARS = 100;

// How often the regular contribution is made: times per year, and the words that name it.
export const CONTRIB_PERIODS = {
  weekly: 52,
  biweekly: 26,
  semimonthly: 24,
  monthly: 12,
  quarterly: 4,
  annually: 1,
};
const CONTRIB_OPTIONS = [
  { value: 'weekly', label: 'per week' },
  { value: 'biweekly', label: 'every 2 weeks' },
  { value: 'semimonthly', label: 'twice a month' },
  { value: 'monthly', label: 'per month' },
  { value: 'quarterly', label: 'per quarter' },
  { value: 'annually', label: 'per year' },
];
const CONTRIB_UNIT = {
  weekly: 'a week',
  biweekly: 'every two weeks',
  semimonthly: 'twice a month',
  monthly: 'a month',
  quarterly: 'a quarter',
  annually: 'a year',
};
// What you put in, as a phrase: "$500 a month", or "$100 a week plus $5,000 a year" with an annual lump sum.
export function contributionPhrase(v, fmt) {
  const parts = [];
  if (v.monthly > 0 || !(v.annual > 0)) parts.push(`${fmt(v.monthly)} ${contribUnit(v)}`);
  if (v.annual > 0) parts.push(`${fmt(v.annual)} a year`);
  return parts.join(' plus ');
}
// The year-by-year table's caption: when in each contribution period the money goes in.
const CONTRIB_PERIOD_NAME = {
  weekly: 'week',
  biweekly: 'two-week period',
  semimonthly: 'half-month',
  monthly: 'month',
  quarterly: 'quarter',
  annually: 'year',
};
export function yearsCaption(v) {
  const when = v.timing === 'start' ? 'beginning' : 'end';
  const period = CONTRIB_PERIOD_NAME[v.contribFrequency] ?? CONTRIB_PERIOD_NAME.monthly;
  return `Year by year (contributions at the ${when} of each ${period}${v.annual > 0 ? `, the annual lump sum at the ${when} of each year` : ''})`;
}
// True when any money goes in after the start: a regular contribution or an annual lump sum.
export const contributes = (v) => v.monthly > 0 || v.annual > 0;
// "a month", "a week", "every two weeks" ... for sentences like "$500 a month".
export const contribUnit = (v) => CONTRIB_UNIT[v.contribFrequency] ?? CONTRIB_UNIT.monthly;

// Sensible bounds for the percent inputs that can run away. Negative return and inflation are allowed
// (a losing investment, deflation); the floors keep (1 + rate) and (1 + inflation) well above zero.
export const LIMITS = {
  rate: { min: -20, max: 30 },
  stepUp: { min: 0, max: 20 },
  annualStepUp: { min: 0, max: 20 },
  withdrawStep: { min: 0, max: 20 },
  withdrawFrom: { min: 1, max: MAX_YEARS },
  withdrawPercent: { min: 0, max: 100 },
  variance: { min: 0, max: 15 },
  volatility: { min: 0, max: 40 },
  inflation: { min: -10, max: 30 },
  fee: { min: 0, max: 10 },
  age: { min: 0, max: 100 },
};

// Text for the allowed range of a limited input, e.g. "-20 to 30".
export const limitText = (id) => `${LIMITS[id].min} to ${LIMITS[id].max}`;

// Yearly dividend, as a percent of the balance, that a taxable stock account pays and is taxed on.
export const DIVIDEND_YIELD = 2;

// slider.curve: 2 makes the slider non-linear (finer at the low end) so a wide range stays usable.
// kind: 'money' ($), 'percent' (%), 'years', 'months' (0-11), 'choice'. slider adds a range input beside the box.
export const COMPOUND_FIELDS = [
  {
    id: 'mode',
    label: 'Mode',
    kind: 'choice',
    default: 'have',
    options: [
      { value: 'have', label: 'What will I have?' },
      { value: 'need', label: 'What do I need?' },
    ],
  },
  {
    id: 'start',
    label: 'Starting balance',
    kind: 'money',
    default: 10000,
    slider: { min: 0, max: 10000000, step: 1000, curve: 2 },
    hint: 'What you have invested today. Enter 0 if you are starting from nothing.',
  },
  {
    id: 'monthly',
    label: 'Contribution',
    kind: 'money',
    default: 500,
    slider: { min: 0, max: 100000, step: 50, curve: 2 },
    hint: 'What you add each time you contribute, as often as the period beside it says (per month unless you change it; end or beginning of the period, set below). Enter 0 for a one-time lump sum.',
  },
  {
    id: 'contribFrequency',
    label: 'Contribution frequency',
    kind: 'choice',
    default: 'monthly',
    hint: 'The period beside the amount is how often you contribute it. Per week is 52 times a year, every 2 weeks 26, twice a month 24, per quarter 4 and per year once. Each deposit is placed at its real time in the year, so a weekly saver earns a little more than the same yearly total added monthly.',
    options: CONTRIB_OPTIONS,
  },
  {
    id: 'years',
    label: 'Years',
    kind: 'years',
    default: 30,
    slider: { min: 0, max: MAX_YEARS, step: 1 },
    hint: `How long the money stays invested, in whole years (0–${MAX_YEARS}). Add Months for a term that is not a whole number of years; the year-by-year table then ends with a partial final year. The term must be at least 1 month.`,
  },
  {
    id: 'months',
    label: 'Months',
    kind: 'months',
    default: 0,
    hint: 'Extra months on top of Years, 0–11. 18 months is 1 year and 6 months.',
  },
  {
    id: 'age',
    label: 'Your age (optional)',
    kind: 'age',
    default: null,
    hint: `Optional. Your age today, in whole years (0–100). When set, the headline, the chart and the year-by-year table are labeled by age as well as by year, and Until age appears so you can set the end of the term by age instead of Years. Leave it blank for the plain year-by-year view.`,
  },
  {
    id: 'annual',
    advanced: true,
    label: 'Annual lump sum',
    kind: 'money',
    default: 0,
    slider: { min: 0, max: 1000000, step: 500, curve: 2 },
    hint: 'Optional. A separate amount you add once a year on top of the regular contribution, like an IRA deposit or a bonus. It lands at the start of each year when contributions are made at the beginning of the period, and at the end of each year otherwise. 0 means none.',
  },
  {
    id: 'annualStepUp',
    advanced: true,
    label: 'Increase annual lump sum each year (%)',
    kind: 'percent',
    default: 0,
    slider: { min: 0, max: 10, step: 0.5 },
    hint: 'Raises the annual lump sum by this percent each year after the first. 0 keeps it flat. It only applies while you are still contributing.',
  },
  {
    id: 'contributeYears',
    advanced: true,
    label: 'Contribute for (years)',
    kind: 'years',
    default: 30,
    slider: { min: 0, max: MAX_YEARS, step: 1 },
    hint: 'How many years you keep adding the contribution and the annual lump sum. After that the balance keeps compounding, with no new money, until the end of the term. It follows the term (Years and Months) unless you change it, and cannot be longer than it.',
  },
  {
    id: 'contributeMonths',
    advanced: true,
    label: 'Contribute for (months)',
    kind: 'months',
    default: 0,
    hint: 'Extra months of contributions on top of Contribute for (years), 0–11.',
  },
  {
    id: 'stepUp',
    advanced: true,
    label: 'Increase contribution each year (%)',
    kind: 'percent',
    default: 0,
    slider: { min: 0, max: 10, step: 0.5 },
    hint: 'Raises the regular contribution by this percent at the start of each year after the first, like a raise or a cost-of-living bump. 0 keeps it flat. It only applies while you are still contributing.',
  },
  {
    id: 'withdrawMode',
    advanced: true,
    label: 'Withdraw',
    kind: 'choice',
    default: 'amount',
    hint: 'A fixed dollar amount each time, a percent of the balance at the moment of each withdrawal, or a percent of the interest earned since the previous withdrawal (nothing is taken if that interest is negative). The amount below is used for the fixed mode; the percent below for the other two.',
    options: [
      { value: 'amount', label: 'A fixed amount' },
      { value: 'percentBalance', label: 'A percent of the balance' },
      { value: 'percentEarnings', label: 'A percent of the earnings' },
    ],
  },
  {
    id: 'withdrawal',
    advanced: true,
    label: 'Withdrawal amount',
    kind: 'money',
    default: 0,
    slider: { min: 0, max: 5000, step: 50 },
    hint: 'Optional. The fixed amount you take out each time, at the same point in the month as contributions (set below). How often is set by Withdraw every. Enter 0 for no withdrawals. It is capped at what is left, so the balance never goes below zero, and the results say when it runs out. To model saving first and spending later, set Contribute for and Start withdrawing to match. Only used when Withdraw is a fixed amount.',
  },
  {
    id: 'withdrawPercent',
    advanced: true,
    label: 'Withdrawal percent (%)',
    kind: 'percent',
    default: 0,
    slider: { min: 0, max: 10, step: 0.1 },
    hint: 'The percent taken each time when Withdraw is a percent of the balance or of the earnings (0-100). Remember it applies to every withdrawal, so 1% a month is far more than 1% a year. Only used for those two modes.',
  },
  {
    id: 'withdrawFreq',
    advanced: true,
    label: 'Withdraw every',
    kind: 'choice',
    default: 'monthly',
    hint: 'How often the withdrawal is taken. Quarterly, half-yearly and yearly withdrawals happen in the last month of each 3, 6 or 12 months (the first month of each when contributions are at the beginning of the month), counted from the start of year 1, and a withdrawal only happens once the start year is reached.',
    options: [
      { value: 'monthly', label: 'Month' },
      { value: 'quarterly', label: 'Quarter' },
      { value: 'semiannually', label: 'Half year' },
      { value: 'yearly', label: 'Year' },
    ],
  },
  {
    id: 'withdrawFrom',
    advanced: true,
    label: 'Start withdrawing in year',
    kind: 'years',
    default: 1,
    slider: { min: 1, max: 60, step: 1 },
    hint: 'The year withdrawals begin (1 is the first year). Contributions and withdrawals can overlap. A year after the end of Years means no withdrawals are taken. Only used when the monthly withdrawal is above 0.',
  },
  {
    id: 'withdrawStep',
    advanced: true,
    label: 'Increase withdrawal each year (%)',
    kind: 'percent',
    default: 0,
    slider: { min: 0, max: 10, step: 0.5 },
    hint: 'Raises a fixed withdrawal by this percent at the start of each year after the first withdrawal year, for example to keep up with inflation. 0 keeps it flat. Not used for the percent modes.',
  },
  {
    id: 'rate',
    label: 'Annual return (%)',
    kind: 'percent',
    default: 7,
    slider: { min: 0, max: 15, step: 0.1 },
    hint: 'The yearly growth you expect before inflation and taxes. Negative is allowed for a losing investment (-20 to 30). Stocks have averaged about 7–10% over the long run; savings accounts earn far less. Typical planning range 3–8%.',
  },
  {
    id: 'rateBasis',
    advanced: true,
    label: 'Return is quoted as',
    kind: 'choice',
    default: 'effective',
    hint: 'Effective means the balance grows by exactly this percent over a year, however often interest is added: 9% turns $100 into $109. This is how long-run market returns are quoted. Nominal (APR) is the rate before compounding, as loans and CDs quote it: 9% compounded monthly adds 0.75% a month and grows 9.38% a year.',
    options: [
      { value: 'effective', label: 'Effective annual rate (APY)' },
      { value: 'nominal', label: 'Nominal rate (APR)' },
    ],
  },
  {
    id: 'variance',
    advanced: true,
    label: 'Return range (± percentage points)',
    kind: 'percent',
    default: 0,
    slider: { min: 0, max: 5, step: 0.5 },
    hint: 'Optional. Shows the result at the annual return minus and plus this many percentage points. With a 9% return and this set to 2, the chart shades the range between a 7% and an 11% return, and the results state the balance range. 0 shows a single line.',
  },
  {
    id: 'volatility',
    advanced: true,
    label: 'Volatility (std. deviation, % per year)',
    kind: 'percent',
    default: 0,
    slider: { min: 0, max: 30, step: 1 },
    hint: 'Optional. How much the return swings from year to year (about 15 for a stock-heavy mix, 5 for bonds). Above 0, the page runs 2,000 simulated market histories and shades the 10th to 90th percentile range of balances on the chart. 0 turns it off.',
  },
  {
    id: 'target',
    advanced: true,
    label: 'Target balance (optional)',
    kind: 'money',
    default: 0,
    slider: { min: 0, max: 5000000, step: 50000 },
    hint: "A balance you want to reach by the end of Years, in the dollars the results are shown in (set Show results in to Today's dollars to name a goal in today's buying power). Leave at 0 to skip it. When set, the page shows the contribution, the years and the return needed to reach it, changing one thing at a time, and marks the target on the chart.",
  },
  {
    id: 'frequency',
    advanced: true,
    label: 'Compounding',
    kind: 'choice',
    default: 'monthly',
    hint: 'How often interest is added to the balance. An effective annual return grows by that percent over a year whatever you pick here; with a nominal rate, monthly adds one twelfth of the rate each month; annually adds the full rate once a year, and semiannually and quarterly split the year the same way (contributions made inside a period earn simple interest until it ends). Daily and continuous compounding grow the balance a little faster than monthly.',
    options: [
      { value: 'annually', label: 'Annually' },
      { value: 'semiannually', label: 'Semiannually' },
      { value: 'quarterly', label: 'Quarterly' },
      { value: 'monthly', label: 'Monthly' },
      { value: 'daily', label: 'Daily' },
      { value: 'continuous', label: 'Continuously' },
    ],
  },
  {
    id: 'timing',
    advanced: true,
    label: 'Contributions made',
    kind: 'choice',
    default: 'end',
    hint: "End of period: each contribution lands after that period's interest, so it starts earning the next period. Beginning of period: it lands first and earns interest for the whole period (a week, a month, a quarter or a year, as the frequency says), worth about one extra period of growth per contribution.",
    options: [
      { value: 'end', label: 'End of period' },
      { value: 'start', label: 'Beginning of period' },
    ],
  },
  {
    id: 'accountType',
    advanced: true,
    label: 'Account type',
    kind: 'choice',
    default: 'interest',
    hint:
      "How the money is taxed. Taxable, interest: each period's interest is taxed as it is earned (a savings account, CD or bonds). Tax-free: nothing is taxed (a Roth IRA). Tax-deferred: nothing is taxed until you withdraw, so the whole balance is taxed at the end (a 401(k) or traditional IRA). Taxable, stocks: a small yearly dividend (" +
      DIVIDEND_YIELD +
      '% of the balance) is taxed each year and the rest of the gain is taxed when you sell at the end. Results are the after-tax balance.',
    options: [
      { value: 'interest', label: 'Taxable: interest' },
      { value: 'stocks', label: 'Taxable: stocks' },
      { value: 'deferred', label: 'Tax-deferred (401(k), traditional IRA)' },
      { value: 'free', label: 'Tax-free (Roth)' },
    ],
  },
  {
    id: 'taxRate',
    advanced: true,
    label: 'Tax rate (%)',
    kind: 'percent',
    default: 0,
    slider: { min: 0, max: 50, step: 1 },
    hint: "Your tax rate for the account type above: on each period's interest (taxable, interest), on the dividends and the final gain (taxable, stocks), or on the whole balance at the end (tax-deferred). Ignored for tax-free. At 0 nothing is taxed. 0–100%.",
  },
  {
    id: 'fee',
    advanced: true,
    label: 'Annual fees (% of balance)',
    kind: 'percent',
    default: 0,
    slider: { min: 0, max: 3, step: 0.05 },
    hint: 'Optional. Fund expense ratio plus any advisory fee, as a percent of the balance per year. It is charged monthly (a twelfth each month) on the whole balance, so it comes out of the growth and reduces what compounds. 0 ignores fees. 0–10%.',
  },
  {
    id: 'inflation',
    advanced: true,
    label: 'Inflation (% per year)',
    kind: 'percent',
    default: 3,
    slider: { min: 0, max: 10, step: 0.1 },
    hint: "Shown next to the result as the balance in today's dollars, and used for the tables and chart when Show results in is Today's dollars: each year's balance is divided by (1 + inflation) for every year that has passed. The long-run US average is about 3%. Negative is allowed for deflation (-10 to 30).",
  },
  {
    id: 'basis',
    advanced: true,
    label: 'Show results in',
    kind: 'choice',
    default: 'future',
    hint: "Future dollars are the plain amounts you will see on the statement. Today's dollars restate the balance in what it could buy at today's prices.",
    options: [
      { value: 'future', label: 'Future dollars' },
      { value: 'today', label: "Today's dollars" },
    ],
  },
];

// The Advanced inputs whose value differs from its default (Contribute for is measured against the term,
// which it follows), so the page can badge the disclosure when something hidden is changing the result.
export function advancedChanged(v) {
  return COMPOUND_FIELDS.filter(
    (f) =>
      f.advanced &&
      v[f.id] !==
        (f.id === 'contributeYears' ? v.years : f.id === 'contributeMonths' ? v.months : f.default),
  ).map((f) => f.label);
}

// A curved slider is positions 0..SLIDER_STEPS mapped to min..max along a power curve.
export const SLIDER_STEPS = 1000;
export function sliderValue(f, pos) {
  const { min, max, step, curve } = f.slider;
  if (!curve) return Number(pos);
  const raw = min + (max - min) * (Number(pos) / SLIDER_STEPS) ** curve;
  return Math.min(max, Math.max(min, Math.round(raw / step) * step));
}
export function sliderPos(f, n) {
  const { min, max, curve } = f.slider;
  if (!curve) return n;
  const t = Math.min(1, Math.max(0, (n - min) / (max - min)));
  return Math.round(t ** (1 / curve) * SLIDER_STEPS);
}

// A preset sets only the inputs it names (its `label` spells them out for screen readers, `name` and `detail` are the two lines on its chip; "$X/month" also sets the contribution
// frequency to monthly) and leaves the rest as the user had them.
export const COMPOUND_PRESETS = [
  {
    id: 'retirement',
    name: 'Retirement saver',
    detail: '$500/mo · 7% · 30 yrs',
    label: 'Retirement saver: $500/month, 7%, 30 years',
    values: { monthly: 500, contribFrequency: 'monthly', rate: 7, years: 30 },
  },
  {
    id: 'first100k',
    name: 'First $100K',
    detail: '$250/mo · 7% · 15 yrs',
    label: 'First $100K: $250/month, 7%, 15 years',
    values: { monthly: 250, contribFrequency: 'monthly', rate: 7, years: 15 },
  },
  {
    id: 'college',
    name: 'College fund',
    detail: '$300/mo · 6% · 18 yrs',
    label: 'College fund: $300/month, 6%, 18 years',
    values: { monthly: 300, contribFrequency: 'monthly', rate: 6, years: 18 },
  },
  {
    id: 'stopearly',
    name: 'Save, then let it grow',
    detail: '$500/mo · 7% · save 20 of 30 yrs',
    label: 'Save, then let it grow: $500/month, 7%, contribute 20 years, 30 years',
    values: { monthly: 500, contribFrequency: 'monthly', rate: 7, contributeYears: 20, years: 30 },
  },
];

// Small-habit presets: a relatable amount from zero, 7% for 30 years. Daily is not a contribution
// frequency, so "$5 a day" is saved as $35 a week. `habit` is the phrase the one-line hook opens with.
const habit = (id, habitText, name, detail, monthly, contribFrequency) => ({
  id,
  habit: habitText,
  name,
  detail,
  label: detail ? `${name} (${detail})` : name,
  values: {
    start: 0,
    monthly,
    contribFrequency,
    annual: 0,
    rate: 7,
    years: 30,
    months: 0,
    contributeYears: 30,
    contributeMonths: 0,
  },
});
export const HABIT_PRESETS = [
  habit('coffee', '$5 a day', '$5 a day', 'a coffee', 35, 'weekly'),
  habit('streaming', '$15 a month', '$15 a month', 'a streaming plan', 15, 'monthly'),
  habit('hundred', '$100 a month', '$100 a month', '', 100, 'monthly'),
];

// "$5 a day for 30 years becomes about $X at 7%." where $X is the page's own future value.
export const habitHook = (p, futureValue, today) =>
  `${p.habit} for ${p.values.years} years becomes about ${roundedMoney(futureValue)} at ${p.values.rate}%${today ? " (today's dollars)" : ''}.`;

export function compoundDefaults() {
  const v = {};
  for (const f of COMPOUND_FIELDS) v[f.id] = f.default;
  return v;
}

// Plain-number read of a typed amount: commas, spaces and a dollar sign are ignored.
export function parseNumber(raw) {
  const text = String(raw ?? '').replace(/[\s$,%]/g, '');
  return text === '' ? NaN : Number(text);
}

// Names of the fields whose value cannot be used, for an "Enter a valid value for" message.
export function invalidCompound(v) {
  const bad = [];
  for (const f of COMPOUND_FIELDS) {
    const x = v[f.id];
    if (f.kind === 'choice') {
      if (!f.options.some((o) => o.value === x)) bad.push(f.label);
      continue;
    }
    if (f.kind === 'age') {
      if (x != null && !(Number.isInteger(x) && x >= LIMITS.age.min && x <= LIMITS.age.max))
        bad.push(f.label);
      continue;
    }
    const lim = LIMITS[f.id];
    if (!Number.isFinite(x) || x < (lim ? lim.min : 0) || (lim && x > lim.max)) bad.push(f.label);
    else if (f.id === 'taxRate' && x > 100) bad.push(f.label);
    else if (
      f.id === 'years' &&
      (!Number.isInteger(x) ||
        x > MAX_YEARS ||
        !(termMonths(v) >= 1 && termMonths(v) <= MAX_YEARS * 12))
    )
      bad.push(f.label);
    else if (f.id === 'withdrawFrom' && (!Number.isInteger(x) || x < 1 || x > MAX_YEARS))
      bad.push(f.label);
    else if ((f.id === 'months' || f.id === 'contributeMonths') && (!Number.isInteger(x) || x > 11))
      bad.push(f.label);
    else if (f.id === 'contributeYears' && !Number.isInteger(x)) bad.push(f.label);
  }
  return bad;
}

// Months between withdrawals for each frequency choice.
export const WITHDRAW_MONTHS = { monthly: 1, quarterly: 3, semiannually: 6, yearly: 12 };

// Whether the plan takes money out at all: a fixed amount above 0, or a percent above 0 in the percent modes.
export const withdrawsOn = (v) =>
  (v.withdrawMode ?? 'amount') === 'amount' ? v.withdrawal > 0 : v.withdrawPercent > 0;

// The whole term in months: Years plus Months.
export const termMonths = (v) => v.years * 12 + (Number.isFinite(v.months) ? v.months : 0);

// The same plan with a different term, in months.
export const withTerm = (v, months) => ({
  ...v,
  years: Math.floor(months / 12),
  months: months % 12,
});

// How many months the contributions run: never more than the term, and all of it when unset.
export const contributionMonths = (v) =>
  v.contributeYears == null
    ? termMonths(v)
    : Math.min(v.contributeYears * 12 + (v.contributeMonths ?? 0), termMonths(v));

// Months as plain words: 18 -> "1 year 6 months", 360 -> "30 years".
export function monthsText(n) {
  const y = Math.floor(n / 12);
  const m = n % 12;
  return [
    y > 0 && `${y} year${y === 1 ? '' : 's'}`,
    (m > 0 || y === 0) && `${m} month${m === 1 ? '' : 's'}`,
  ]
    .filter(Boolean)
    .join(' ');
}

// Whether the plan is labeled by age: a whole-number age was entered.
export const hasAge = (v) => v.age != null && Number.isFinite(v.age);

// The age after a number of years on the plan (fractional on a partial year), as words: 45, 10 -> "55", 45, 1.5 -> "46 and 6 mo".
export function ageLabel(age, year) {
  const months = Math.round(year * 12);
  const whole = age + Math.floor(months / 12);
  return months % 12 ? `${whole} and ${months % 12} mo` : String(whole);
}

// A table or chart year (whole, or fractional on a partial final year) as words: 1.5 -> "1 yr 6 mo", 0.5 -> "6 mo", 3 -> "3".
export function yearLabel(year) {
  const months = Math.round(year * 12);
  if (months % 12 === 0) return String(months / 12);
  return [months >= 12 && `${Math.floor(months / 12)} yr`, `${months % 12} mo`]
    .filter(Boolean)
    .join(' ');
}

// Compounding periods per year for each frequency choice.
export const PERIODS_PER_YEAR = {
  annually: 1,
  semiannually: 2,
  quarterly: 4,
  monthly: 12,
  daily: 365,
  continuous: Infinity,
};

export const frequencyLabel = (f) =>
  COMPOUND_FIELDS.find((x) => x.id === 'frequency').options.find((o) => o.value === f).label;

// The frequency the "other choice" comparison uses: annually against monthly, everything else against monthly.
export const altFrequency = (f) => (f === 'monthly' ? 'annually' : 'monthly');

// The nominal yearly rate that compounds k times a year to the stated rate. An effective (APY) rate
// is converted so the balance grows by exactly that much in a year; a nominal (APR) rate is used as is.
export function nominalRate(rate, k, basis) {
  if (basis === 'nominal' || rate === 0) return rate;
  return k === Infinity ? Math.log1p(rate) : k * ((1 + rate) ** (1 / k) - 1);
}

// The yearly growth the stated rate really produces once it compounds (the APY), as a percent.
export function effectiveAnnualRate(v) {
  const k = PERIODS_PER_YEAR[v.frequency] ?? 12;
  const nom = nominalRate(v.rate / 100, k, v.rateBasis);
  return 100 * (k === Infinity ? Math.expm1(nom) : (1 + nom / k) ** k - 1);
}

// The percent of each period's interest taken as tax: only a taxable interest account is taxed as it grows.
export const interestTax = (v) =>
  (v.accountType ?? 'interest') === 'interest' ? (v.taxRate ?? 0) : 0;

// The yearly growth money really gets, as percents: the effective rate, then after tax on the
// interest, then (only in today's dollars) after inflation too. `net` is the last one that applies.
export function growthRates(v) {
  const effective = effectiveAnnualRate(v);
  // The simulation takes the tax off each period's rate, so the yearly growth is that taxed rate compounded.
  const tax = interestTax(v);
  let afterTax = effective;
  if (tax > 0) {
    const k = PERIODS_PER_YEAR[v.frequency] ?? 12;
    const nom = nominalRate(v.rate / 100, k, v.rateBasis) * (1 - tax / 100);
    afterTax = 100 * (k === Infinity ? Math.expm1(nom) : (1 + nom / k) ** k - 1);
  }
  // The monthly fee comes off the balance, so it takes a twelfth of the percent twelve times over.
  const afterFees =
    v.fee > 0 ? (1 + afterTax / 100) * (1 - v.fee / 1200) ** 12 * 100 - 100 : afterTax;
  const real =
    v.basis === 'today' ? ((1 + afterFees / 100) / (1 + (v.inflation ?? 0) / 100) - 1) * 100 : null;
  return { effective, afterTax, afterFees, real, net: real ?? afterFees };
}

// A taxable stock account owes tax on dividends and, on a sale, on the gain, so it does not grow at a
// steady rate: its doubling time is read off the simulated balance after tax instead.
const stocksTaxed = (v) => v.accountType === 'stocks' && (v.taxRate ?? 0) > 0;

// Years for the starting balance alone (no contributions or withdrawals), after the tax a sale would
// trigger, to reach twice what was put in; null when it does not within MAX_YEARS.
function stocksYearsToDouble(v) {
  if (!(v.start > 0)) return null;
  const run = simulateCompound({
    ...v,
    monthly: 0,
    annual: 0,
    withdrawal: 0,
    withdrawPercent: 0,
    years: MAX_YEARS,
    months: 0,
  });
  const rows = v.basis === 'today' ? inTodaysDollars(run, v.inflation).years : run.years;
  return doublingPoints(rows, v.start)[0]?.year ?? null;
}

// Years for a lump sum to double at the rate it really grows (after tax, and after inflation in
// today's dollars); null when that rate leaves nothing to compound.
export function yearsToDouble(v) {
  if (stocksTaxed(v)) return stocksYearsToDouble(v);
  const net = growthRates(v).net / 100;
  return net > 0 ? Math.log(2) / Math.log1p(net) : null;
}

// Text for the "Time to double" tile: the big value and its caption.
export function doubleTileText(v) {
  const years = yearsToDouble(v);
  const adjusts = [
    (interestTax(v) > 0 || stocksTaxed(v)) && 'tax',
    v.fee > 0 && 'fees',
    v.basis === 'today' && 'inflation',
  ]
    .filter(Boolean)
    .join(' and ');
  if (years === null)
    return { value: 'Never', caption: `Needs a positive return after ${adjusts || 'tax'}` };
  const rate = stocksTaxed(v) ? (2 ** (1 / years) - 1) * 100 : growthRates(v).net;
  return {
    value: `${years < 10 ? years.toFixed(1) : Math.round(years)} years`,
    caption: adjusts
      ? `Money growing ${rate.toFixed(2)}% a year, after ${adjusts}`
      : `Money invested at the ${rate.toFixed(2)}% effective rate`,
  };
}

// Year-by-year growth. The monthly contribution rises by stepUp percent each year after the first.
// Interest is taxed at taxRate as it is earned (each month's interest when compounding
// monthly or more often; each period's interest otherwise), so only the after-tax part joins the balance
// and compounds; interest, totalInterest and the balances are all after tax. Contributions are made at the end of each month, or the beginning when
// timing is 'start'. Compounding every month or more often grows the balance by a monthly factor
// (monthly adds rate/12 of the balance each month; daily and continuous use their equivalent
// monthly factor); a beginning-of-month contribution is added first, so it earns that month too.
// Annual, semiannual and quarterly compounding add rate/periods to the balance at the start of the
// period once per period, while the period's contributions earn simple interest (rate/periods x
// months remaining / months in the period, one more month each when made at the beginning of the
// month) that joins the balance when the period ends. A term that is not a whole number of years
// ends with a partial final row (its year is fractional); deposits that fall after the end of the term
// are not made, and a compounding period cut short by the end of the term earns pro rata.
// rateAt, when given, is a function from the year (1-based) to that year's stated return in percent,
// used by the market simulation; otherwise every year earns v.rate.
export function simulateCompound(v, rateAt = null) {
  const k = PERIODS_PER_YEAR[v.frequency];
  let r = nominalRate(v.rate / 100, k, v.rateBasis);
  const keep = 1 - interestTax(v) / 100;
  const type = v.accountType ?? 'interest';
  const t = (v.taxRate ?? 0) / 100;
  const div = type === 'stocks' ? DIVIDEND_YIELD / 100 : 0;
  // Value after the tax a sale or withdrawal would trigger; basis is what has been paid in (plus reinvested dividends).
  const after = (bal, basis) =>
    type === 'deferred'
      ? bal * (1 - t)
      : type === 'stocks'
        ? bal - t * Math.max(0, bal - basis)
        : bal;
  let basis = v.start;
  let shown = after(v.start, basis);
  const early = v.timing === 'start';
  const term = termMonths(v);
  const payMonths = contributionMonths(v);
  const n = CONTRIB_PERIODS[v.contribFrequency] ?? 12;
  // Interest rate earned over one month when compounding at least monthly.
  // The tax comes off each period's interest, so for k >= 12 it scales the rate itself.
  let rm = r * keep;
  let monthRate =
    k === 12 ? rm / 12 : k === Infinity ? Math.expm1(rm / 12) : (1 + rm / k) ** (k / 12) - 1;
  const slots = k >= 12 ? 12 : k;
  // Where a deposit at fraction t of the year falls: its slot, and how far into it (0..1).
  const place = (t) => {
    const pos = t * slots;
    const slot = Math.min(
      slots - 1,
      Math.max(0, early ? Math.floor(pos + 1e-9) : Math.ceil(pos - 1e-9) - 1),
    );
    return { slot, tau: Math.min(1, Math.max(0, pos - slot)) };
  };
  const regular = Array.from({ length: n }, (_, i) => place((early ? i : i + 1) / n));
  const lump = place(early ? 0 : 1);
  const span = 12 / k;
  // The month of its period (1..span) a deposit at fraction tau of the period falls in.
  const monthIn = (tau) =>
    Math.min(
      span,
      Math.max(1, early ? Math.floor(tau * span + 1e-9) + 1 : Math.ceil(tau * span - 1e-9)),
    );
  // The month of the year (1..12) a deposit in slot s at fraction tau falls in.
  const depMonth = (s, tau) => (k >= 12 ? s + 1 : s * span + monthIn(tau));
  const wStart = v.withdrawFrom ?? 1;
  const wBase = v.withdrawal ?? 0;
  const mode = v.withdrawMode ?? 'amount';
  const wEvery = WITHDRAW_MONTHS[v.withdrawFreq ?? 'monthly'];
  const wPct = (v.withdrawPercent ?? 0) / 100;
  // Interest earned since the last withdrawal (or the plan's start), for the percent-of-earnings mode.
  let earned = 0;
  let balance = v.start;
  let contributed = v.start;
  let withdrawn = 0;
  let totalFees = 0;
  // The annual fee is a twelfth of the percent taken from the balance each month (per period, compounded, when interest is added less often).
  const feeKeep = 1 - (v.fee ?? 0) / 1200;
  let runsOut = null;
  const years = [];
  // The same run month by month (for the monthly schedule). Below monthly compounding, interest
  // joins the balance only when its period ends, so it shows up in that period's last month.
  const months = [];
  const pushMonth = (y, m, contributions, withdrawals, interest, bal, paid, paidOut) =>
    months.push({
      month: (y - 1) * 12 + m,
      year: y,
      contributions,
      withdrawals,
      interest,
      balance: bal,
      totalContributed: paid,
      totalWithdrawn: paidOut,
      totalInterest: bal - paid + paidOut,
    });
  const rows = Math.ceil(term / 12);
  for (let y = 1; y <= rows; y++) {
    if (rateAt) {
      r = nominalRate(rateAt(y) / 100, k, v.rateBasis);
      rm = r * keep;
      monthRate =
        k === 12 ? rm / 12 : k === Infinity ? Math.expm1(rm / 12) : (1 + rm / k) ** (k / 12) - 1;
    }
    let interest = 0;
    let added = 0;
    let fees = 0;
    let taken = 0;
    // A partial final year covers only the months left in the term.
    const nm = Math.min(12, term - 12 * (y - 1));
    const paying = 12 * (y - 1) < payMonths;
    const amount = paying ? v.monthly * (1 + (v.stepUp ?? 0) / 100) ** (y - 1) : 0;
    const lumpSum = paying ? (v.annual ?? 0) * (1 + (v.annualStepUp ?? 0) / 100) ** (y - 1) : 0;
    const yearAmount = wBase * (1 + (v.withdrawStep ?? 0) / 100) ** (y - wStart);
    // What month m of this year asks to take out, given the cash on hand. Zero outside the start year and off the withdrawal schedule.
    const wantAt = (m, cash) => {
      const abs = (y - 1) * 12 + m;
      if (y < wStart || (early ? (abs - 1) % wEvery : abs % wEvery) !== 0) return 0;
      return mode === 'amount'
        ? yearAmount
        : mode === 'percentBalance'
          ? Math.max(cash, 0) * wPct
          : Math.max(earned, 0) * wPct;
    };
    // After a month's interest and withdrawal: a withdrawal month restarts the earnings count, as does any month before withdrawals begin.
    const settle = (m) => {
      if (
        y < wStart ||
        (early ? ((y - 1) * 12 + m - 1) % wEvery : ((y - 1) * 12 + m) % wEvery) === 0
      )
        earned = 0;
    };
    // Money landing in each slot as [amount, tau] pairs.
    const deposits = Array.from({ length: slots }, () => []);
    // A deposit is made only while contributing and before the term ends.
    const due = (s, tau) => {
      const m = depMonth(s, tau);
      return m <= nm && 12 * (y - 1) + m <= payMonths;
    };
    for (const d of regular) if (due(d.slot, d.tau)) deposits[d.slot].push([amount, d.tau]);
    if (lumpSum > 0 && due(lump.slot, lump.tau)) deposits[lump.slot].push([lumpSum, lump.tau]);
    for (let s = 0; k >= 12 ? s < nm : s * span < nm; s++) {
      const paid = deposits[s].reduce((sum, [a]) => sum + a, 0);
      // Cash on hand for a withdrawal at fraction tauW of the slot: the deposits made by then (the balance is added by the caller).
      const landed = (tauW) =>
        deposits[s].reduce((sum, [a, tau]) => sum + (tau <= tauW + 1e-9 ? a : 0), 0);
      if (k >= 12) {
        // Deposits at the slot start join the balance before its interest; the rest earn simple interest for what remains.
        let i =
          balance * monthRate +
          deposits[s].reduce((sum, [a, tau]) => sum + a * (1 - tau) * monthRate, 0);
        // The withdrawal is taken at the same point in the month as contributions and never exceeds the cash on hand.
        const tauW = early ? 0 : 1;
        if (!early) earned += i;
        const cash = balance + landed(tauW) + (early ? 0 : i);
        const want = wantAt(s + 1, cash);
        const got = want > 0 ? Math.min(want, Math.max(cash, 0)) : 0;
        if (got < want && !runsOut) runsOut = { year: y, month: (y - 1) * 12 + s + 1 };
        i -= got * monthRate * (1 - tauW);
        if (early) earned += i;
        balance += i + paid - got;
        const fee = balance * (1 - feeKeep);
        balance -= fee;
        fees += fee;
        settle(s + 1);
        interest += i;
        taken += got;
        added += paid;
        pushMonth(y, s + 1, paid, got, i - fee, balance, contributed + added, withdrawn + taken);
      } else {
        const periodOpen = balance;
        // A period cut short by the end of the term earns only for the months it has; later dates earn nothing.
        const len = Math.min(span, nm - s * span);
        const left = (x) => Math.max(0, x - (1 - len / span));
        let periodInterest =
          balance * (r / k) * (len / span) +
          deposits[s].reduce((sum, [a, tau]) => sum + a * (r / k) * left(1 - tau), 0);
        let periodTaken = 0;
        const gots = [];
        for (let j = 1; j <= len; j++) {
          // Interest is simple within the period, so a month's withdrawal is limited to the cash on hand
          // (the opening balance plus deposits made by then, less what was already taken) and never drives the interest below zero.
          const tauW = (early ? j - 1 : j) / span;
          const cash = periodOpen + landed(tauW) - periodTaken;
          earned += (periodOpen * (r / k) * keep) / span;
          const want = wantAt(s * span + j, cash);
          const got = want > 0 ? Math.min(want, Math.max(cash, 0)) : 0;
          settle(s * span + j);
          if (got < want && !runsOut) runsOut = { year: y, month: (y - 1) * 12 + s * span + j };
          periodInterest -= got * (r / k) * left(1 - tauW);
          periodTaken += got;
          gots.push(got);
        }
        periodInterest *= keep;
        const takenBefore = periodTaken;
        balance = periodOpen + paid - periodTaken + periodInterest;
        // A negative return can leave the period short even after the cash cap; what could not be covered was never paid out.
        if (balance < 0 && periodTaken > 0) {
          const short = Math.min(-balance, periodTaken);
          periodTaken -= short;
          balance += short;
          if (!runsOut) runsOut = { year: y, month: (y - 1) * 12 + s * span + len };
        }
        if (Math.abs(balance) < 1e-9) balance = 0;
        const fee = balance * (1 - feeKeep ** len);
        balance -= fee;
        fees += fee;
        // Spread the period's deposits and withdrawals over its months (withdrawals scaled if the clamp above trimmed them); interest lands in the last month.
        const paidIn = Array.from({ length: span }, () => 0);
        for (const d of deposits[s]) paidIn[monthIn(d[1]) - 1] += d[0];
        const scale = takenBefore > 0 ? periodTaken / takenBefore : 1;
        let cumPaid = 0;
        let cumTaken = 0;
        for (let j = 1; j <= len; j++) {
          const w = (gots[j - 1] ?? 0) * scale;
          cumPaid += paidIn[j - 1];
          cumTaken += w;
          pushMonth(
            y,
            s * span + j,
            paidIn[j - 1],
            w,
            j === len ? periodInterest - fee : 0,
            periodOpen + cumPaid - cumTaken + (j === len ? periodInterest - fee : 0),
            contributed + added + cumPaid,
            withdrawn + taken + cumTaken,
          );
        }
        interest += periodInterest;
        taken += periodTaken;
        added += paid;
      }
    }
    contributed += added;
    withdrawn += taken;
    basis += added;
    if (div > 0) {
      // Dividends are taxed each year; what is left is reinvested and counts as money paid in.
      const paid = balance * div * (nm / 12);
      balance -= paid * t;
      basis += paid * (1 - t);
    }
    const value = after(balance, basis);
    if (type === 'deferred' || type === 'stocks') interest = value - shown - added + taken;
    else interest -= fees;
    shown = value;
    totalFees += fees;
    years.push({
      year: y === rows ? term / 12 : y,
      contributions: added,
      withdrawals: taken,
      interest,
      fees,
      balance: value,
      totalContributed: contributed,
      totalWithdrawn: withdrawn,
      totalInterest: value - contributed + withdrawn,
    });
  }
  const last = years[years.length - 1];
  return {
    years,
    months,
    start: v.start,
    futureValue: last.balance,
    contributed: last.totalContributed,
    withdrawn,
    runsOut,
    interest: last.totalInterest,
    fees: totalFees,
  };
}

// The target a switch to "What do I need?" starts from when none is set yet.
export const GOAL_STARTER = 1000000;
export const goalMode = (v) => v.mode === 'need';

// The hero's answer in "What do I need?": { label, figure, sub } for the contribution that reaches the target, with the
// shortfall of the plan as entered. g is solveGoal(v) (null with no target). money formats a dollar amount.
export function goalHero(v, g, money, unit = '') {
  const term = monthsText(termMonths(v));
  if (!g)
    return {
      label: `Contribution needed after ${term}${unit}`,
      figure: 'Enter a target',
      sub: 'Type the balance you want in Target balance, and this shows what to contribute to reach it.',
    };
  const label = `To reach ${money(g.target)} after ${term}${unit}, contribute`;
  const gap = g.met
    ? `Your plan as entered (${contributionPhrase(v, money)}) already reaches it, ending at ${money(g.current)}.`
    : `Your plan as entered (${contributionPhrase(v, money)}) ends at ${money(g.current)}, ${money(g.target - g.current)} short.`;
  const { status, value } = g.monthly;
  if (status === 'ok')
    return { label, figure: `${money(Math.ceil(value))} ${contribUnit(v)}`, sub: gap };
  if (status === 'already')
    return {
      label,
      figure: 'Nothing more',
      sub: `Your starting balance alone grows to the target. ${gap}`,
    };
  return {
    label,
    figure: 'Not reachable',
    sub: `${contributionMonths(v) === 0 ? 'You contribute for 0 months, so the contribution changes nothing' : 'No contribution amount reaches it in this time'}. ${gap}`,
  };
}

// Goal seek: what it would take to end at v.target (in the dollars the results are shown in), changing
// one input at a time and leaving the rest as entered. Each answer is { status, value }: 'ok' with the
// amount, 'already' when the plan as entered gets there with none needed (contribution) or at any return
// (rate), or 'none' when no value in range can. Null when no target is set.
export function solveGoal(v) {
  if (!(v.target > 0)) return null;
  const show = (x) => {
    const r = simulateCompound(x);
    return x.basis === 'today' ? inTodaysDollars(r, x.inflation) : r;
  };
  const balance = (x) => show(x).futureValue;
  const goal = v.target;
  const current = balance(v);
  const bisect = (lo, hi, at) => {
    for (let k = 0; k < 60; k++) {
      const m = (lo + hi) / 2;
      if (at(m) >= goal) hi = m;
      else lo = m;
    }
    return hi;
  };

  let monthly;
  const withMonthly = (x) => balance({ ...v, monthly: x });
  if (withMonthly(0) >= goal) monthly = { status: 'already', value: 0 };
  else {
    let hi = Math.max(v.monthly, 100);
    while (hi < 1e9 && withMonthly(hi) < goal) hi *= 2;
    monthly =
      withMonthly(hi) >= goal
        ? { status: 'ok', value: Math.ceil(bisect(0, hi, withMonthly) * 100) / 100 }
        : { status: 'none' };
  }

  // Whole years, up to MAX_YEARS (any extra months are dropped). Contributions keep going to the end unless Contribute for was cut short.
  const toEnd = contributionMonths(v) === termMonths(v);
  const run = show({
    ...v,
    years: MAX_YEARS,
    months: 0,
    ...(toEnd && { contributeYears: MAX_YEARS, contributeMonths: 0 }),
  });
  const hit = run.years.find((y) => y.balance >= goal);
  const years = hit ? { status: 'ok', value: hit.year } : { status: 'none' };

  let rate;
  const withRate = (x) => balance({ ...v, rate: x });
  if (withRate(LIMITS.rate.min) >= goal) rate = { status: 'already', value: LIMITS.rate.min };
  else if (withRate(LIMITS.rate.max) < goal) rate = { status: 'none' };
  else
    rate = {
      status: 'ok',
      value: Math.ceil(bisect(LIMITS.rate.min, LIMITS.rate.max, withRate) * 100) / 100,
    };

  return { target: goal, current, met: current >= goal, monthly, years, rate };
}

// Best and worst case: the same plan at the return minus and plus the variance (never below the lowest return the page accepts),
// in the dollars the results are shown in. Null when no variance is set.
export function returnRange(v) {
  if (!(v.variance > 0)) return null;
  const run = (rate) => {
    const r = simulateCompound({ ...v, rate });
    return v.basis === 'today' ? inTodaysDollars(r, v.inflation) : r;
  };
  const lowRate = Math.max(LIMITS.rate.min, v.rate - v.variance);
  const highRate = v.rate + v.variance;
  return { lowRate, highRate, low: run(lowRate), high: run(highRate) };
}

export const SIM_RUNS = 2000;
export const SIM_PERCENTILES = [10, 50, 90];

// Small seeded generator (mulberry32), so the same inputs always draw the same market histories.
function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Standard normal draws (Box-Muller) from a uniform source.
function normalDraws(rand) {
  return () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
}

// Market simulation: the plan run SIM_RUNS times with a random return each year. A year's growth is
// (1 + return) x exp(volatility x Z - volatility^2 / 2) with Z a standard normal, so the average growth
// stays at the stated return, a year can lose money but never more than all of it, and the order of good
// and bad years matters. Returns the 10th, 50th and 90th percentile balance of each year, in the dollars
// the results are shown in (low, mid and high are { years } shaped like simulateCompound's output), and
// null when no volatility is set.
export function marketSimulation(v, runs = SIM_RUNS) {
  if (!(v.volatility > 0)) return null;
  const sigma = v.volatility / 100;
  const draw = normalDraws(seededRandom(20240229));
  const today = v.basis === 'today';
  const paths = [];
  for (let i = 0; i < runs; i++) {
    const rates = [];
    const r = simulateCompound(v, (y) => {
      while (rates.length < y)
        rates.push(100 * ((1 + v.rate / 100) * Math.exp(sigma * draw() - (sigma * sigma) / 2) - 1));
      return rates[y - 1];
    });
    paths.push((today ? inTodaysDollars(r, v.inflation) : r).years.map((y) => y.balance));
  }
  const pick = (p) => {
    return paths[0].map((_, y) => {
      const col = paths.map((path) => path[y]).sort((a, b) => a - b);
      return col[Math.min(col.length - 1, Math.floor((p / 100) * col.length))];
    });
  };
  const plain = simulateCompound(v);
  const base = today ? inTodaysDollars(plain, v.inflation) : plain;
  const shape = (balances) => ({
    years: base.years.map((row, i) => ({ ...row, balance: balances[i] })),
  });
  const [low, mid, high] = SIM_PERCENTILES.map((p) => pick(p));
  return {
    runs,
    volatility: v.volatility,
    low: shape(low),
    mid: shape(mid),
    high: shape(high),
    lowBalance: low[low.length - 1],
    midBalance: mid[mid.length - 1],
    highBalance: high[high.length - 1],
  };
}

export const WAIT_YEARS = 10;
export const WAIT_CHOICES = [1, 5, 10];

// The same plan run twice for the same end date: starting now, and starting `wait` years later (so
// that many fewer years of the same contribution, return and compounding). A term no longer than the
// wait scales the wait down to half the term instead of hiding the comparison; null only when the
// term is under two months or withdrawals are on. In today's-dollars mode both balances (which land
// on the same date) are divided by (1 + inflation)^years and the gap is recomputed from them; what
// was contributed is restated the same way, each at the year it was paid. nowLine and laterLine are
// the balance at each year-end ({ t, balance }, t in years from today) for the two-line chart; the
// later plan's starting balance sits idle (0%) until it starts.
export function compareStartingLater(v, wait = WAIT_YEARS) {
  const term = termMonths(v);
  if (withdrawsOn(v) || term < 2) return null;
  const scaled = wait * 12 >= term;
  const waitMonths = scaled ? Math.floor(term / 2) : wait * 12;
  const waitYears = waitMonths / 12;
  const now = simulateCompound(v);
  const later = simulateCompound(withTerm(v, term - waitMonths));
  const today = v.basis === 'today';
  const real = (t) => (today ? (1 + v.inflation / 100) ** t : 1);
  const deflate = real(term / 12);
  // Dollars paid at calendar year t are divided by (1 + inflation)^t; the later plan's year 1 is year waitYears + 1.
  const paid = (r, offset) =>
    today
      ? r.years.reduce(
          (sum, y) => sum + y.contributions / (1 + v.inflation / 100) ** (y.year + offset),
          r.start / (1 + v.inflation / 100) ** offset,
        )
      : r.contributed;
  const nowContributed = paid(now, 0);
  const laterContributed = paid(later, waitYears);
  const nowBalance = now.futureValue / deflate;
  const laterBalance = later.futureValue / deflate;
  const nowLine = [
    { t: 0, balance: v.start },
    ...now.years.map((y) => ({ t: y.year, balance: y.balance / real(y.year) })),
  ];
  const laterLine = [
    { t: 0, balance: v.start },
    { t: waitYears, balance: v.start / real(waitYears) },
    ...later.years.map((y) => ({
      t: waitYears + y.year,
      balance: y.balance / real(waitYears + y.year),
    })),
  ];
  return {
    waitYears,
    waitMonths,
    requestedYears: wait,
    scaled,
    todaysDollars: today,
    now: { futureValue: nowBalance, contributed: nowContributed },
    later: { futureValue: laterBalance, contributed: laterContributed },
    gap: nowBalance - laterBalance,
    extraContributed: nowContributed - laterContributed,
    nowLine,
    laterLine,
  };
}

// The same years with every dollar restated in today's dollars: each year's balance and that year's
// contributions are divided by (1 + inflation)^year, the starting balance is already in today's
// dollars, and interest is the real balance minus the real contributions (negative when inflation
// outruns the return). Each year's interest is the real change in balance less what was added.
export function inTodaysDollars(r, inflation) {
  let prevBalance = r.start;
  let prevContributed = r.start;
  let prevWithdrawn = 0;
  let totalFees = 0;
  const years = r.years.map((y) => {
    const f = (1 + inflation / 100) ** y.year;
    const balance = y.balance / f;
    const contributions = y.contributions / f;
    const withdrawals = (y.withdrawals ?? 0) / f;
    const totalContributed = prevContributed + contributions;
    const totalWithdrawn = prevWithdrawn + withdrawals;
    const interest = balance - prevBalance - contributions + withdrawals;
    prevBalance = balance;
    prevContributed = totalContributed;
    prevWithdrawn = totalWithdrawn;
    totalFees += (y.fees ?? 0) / f;
    return {
      ...y,
      contributions,
      withdrawals,
      interest,
      fees: (y.fees ?? 0) / f,
      balance,
      totalContributed,
      totalWithdrawn,
      totalInterest: balance - totalContributed + totalWithdrawn,
    };
  });
  // Months are restated to match: balances at (1 + inflation)^(month / 12), contributions at their year's factor as above,
  // so each December equals its year row.
  let prevM = r.start;
  let paidM = r.start;
  let outM = 0;
  const months = r.months.map((m) => {
    const balance = m.balance / (1 + inflation / 100) ** (m.month / 12);
    const contributions = m.contributions / (1 + inflation / 100) ** m.year;
    const withdrawals = (m.withdrawals ?? 0) / (1 + inflation / 100) ** m.year;
    paidM += contributions;
    outM += withdrawals;
    const interest = balance - prevM - contributions + withdrawals;
    prevM = balance;
    return {
      ...m,
      balance,
      contributions,
      withdrawals,
      interest,
      totalContributed: paidM,
      totalWithdrawn: outM,
      totalInterest: balance - paidM + outM,
    };
  });
  const last = years[years.length - 1];
  return {
    ...r,
    years,
    months,
    futureValue: last.balance,
    contributed: last.totalContributed,
    withdrawn: last.totalWithdrawn,
    interest: last.totalInterest,
    fees: totalFees,
  };
}

// The final balance split four ways: the starting balance, the contributions, and the interest each earned.
// The plan is linear in what goes in, so the contributions' share is the same plan run with no starting
// balance, and the starting balance's share is the rest. inflation (percent) restates every part in today's
// dollars at the horizon; null leaves them nominal. An interest part is negative when inflation outruns the return.
export function balanceBreakdown(v, inflation = null) {
  const run = (plan) => {
    const r = simulateCompound(plan);
    return inflation == null ? r : inTodaysDollars(r, inflation);
  };
  const whole = run(v);
  const added = run({ ...v, start: 0 });
  // Withdrawals come out of the same pot as contributions, so the contributions' part is net of them.
  const put = whole.contributed - v.start - (whole.withdrawn ?? 0);
  const fromContributions = added.futureValue;
  const fromStart = whole.futureValue - fromContributions;
  return {
    start: v.start,
    contributions: put,
    startInterest: fromStart - v.start,
    contributionInterest: fromContributions - put,
    total: whole.futureValue,
    withdrawn: whole.withdrawn ?? 0,
  };
}

// What each choice is worth: the same plan with the other compounding frequency, and with the other
// contribution timing. gap is the plan as entered minus the alternative, in the same dollars as r.
export function choiceEffects(v, r, inflation) {
  const flip = (change) => {
    const alt = simulateCompound({ ...v, ...change });
    const f = (inflation == null ? alt : inTodaysDollars(alt, inflation)).futureValue;
    return { futureValue: f, gap: r.futureValue - f };
  };
  return {
    frequency: {
      ...flip({ frequency: altFrequency(v.frequency) }),
      alt: altFrequency(v.frequency),
    },
    timing: {
      ...flip({ timing: v.timing === 'end' ? 'start' : 'end' }),
      alt: v.timing === 'end' ? 'start' : 'end',
    },
  };
}

// What the annual fee costs: the same plan with no fee, in the dollars of r (inflation-adjusted when inflation is given).
// Null when no fee is set. gap is what the fee takes from the end balance; paid is the fees charged along the way.
export function feeEffect(v, r, inflation) {
  if (!(v.fee > 0)) return null;
  const alt = simulateCompound({ ...v, fee: 0 });
  const f = (inflation == null ? alt : inTodaysDollars(alt, inflation)).futureValue;
  return { futureValue: f, gap: f - r.futureValue, paid: r.fees };
}

// What moves the needle: the end balance with each lever raised on its own, next to the base case.
// Figures are in the dollars the results are shown in (inflation-adjusted when basis is 'today').
// Each row also carries extra, the money you would put in beyond the base case, because the levers
// cost different amounts and so are not ranked against each other.
// The extra years stop at MAX_YEARS, and the row says how many were actually added.
export const LEVER_STEPS = { monthly: 100, rate: 1, years: 5 };

export function leverTable(v) {
  const finalBalance = (x) => {
    const r = simulateCompound(x);
    return (x.basis === 'today' ? inTodaysDollars(r, x.inflation) : r).futureValue;
  };
  const base = finalBalance(v);
  const baseContributed = simulateCompound(v).contributed;
  const extraYears = Math.min(LEVER_STEPS.years, Math.floor((MAX_YEARS * 12 - termMonths(v)) / 12));
  const levers = [
    {
      id: 'monthly',
      label: `+${usd.format(LEVER_STEPS.monthly)} ${contribUnit(v)}`,
      values: { ...v, monthly: v.monthly + LEVER_STEPS.monthly },
    },
    {
      id: 'rate',
      label: `+${LEVER_STEPS.rate} point of annual return`,
      values: { ...v, rate: v.rate + LEVER_STEPS.rate },
    },
  ];
  if (extraYears > 0)
    levers.push({
      id: 'years',
      label: `+${extraYears} year${extraYears === 1 ? '' : 's'}`,
      values: {
        ...v,
        years: v.years + extraYears,
        ...(contributionMonths(v) === termMonths(v) && {
          contributeYears: v.years + extraYears,
          contributeMonths: v.months ?? 0,
        }),
      },
    });
  const rows = levers.map((l) => {
    const balance = finalBalance(l.values);
    return {
      id: l.id,
      label: l.label,
      balance,
      gain: balance - base,
      extra: simulateCompound(l.values).contributed - baseContributed,
    };
  });
  return { base, rows };
}

const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

// "About" amounts round to the nearest thousand when large, the nearest hundred otherwise.
export function roundedMoney(n) {
  const step = Math.abs(n) >= 10000 ? 1000 : 100;
  return usd.format(Math.round(n / step) * step);
}

// Names the shape when contributions stop before the end; empty when they run throughout or there is nothing to stop.
function stopNote(v) {
  const pay = contributionMonths(v);
  if (!contributes(v) || pay >= termMonths(v)) return '';
  return pay === 0
    ? `you made no ${v.contribFrequency === 'monthly' && !(v.annual > 0) ? 'monthly ' : ''}contributions, so only your starting balance grew`
    : `you contributed for the first ${pay === 12 ? 'year' : monthsText(pay)}, then let it grow`;
}

export function headline(v, r) {
  const yrs = hasAge(v) ? `age ${ageLabel(v.age, termMonths(v) / 12)}` : monthsText(termMonths(v));
  const after = hasAge(v) ? 'By' : 'After';
  if (r.contributed === 0) return `${after} ${yrs}, nothing has been invested yet.`;
  if (r.withdrawn > 0) {
    const today = v.basis === 'today' ? " in today's dollars" : '';
    const end = r.runsOut
      ? `the money runs out ${hasAge(v) ? `by age ${ageLabel(v.age, r.runsOut.year)}` : `in year ${r.runsOut.year}`}`
      : `${roundedMoney(r.futureValue)} is left${today}`;
    return `${after} ${yrs}, you put in ${usd.format(r.contributed)} and took out ${usd.format(r.withdrawn)}${today}; ${end}.`;
  }
  if (v.basis === 'today') {
    const gap =
      r.interest >= 0
        ? `about ${roundedMoney(r.interest)} more than you put in`
        : `about ${roundedMoney(-r.interest)} less than you put in`;
    return `${after} ${yrs}, your ${usd.format(r.contributed)} becomes about ${roundedMoney(r.futureValue)} in today's dollars — ${stopNote(v) || gap}.`;
  }
  return `${after} ${yrs}, your ${usd.format(r.contributed)} becomes about ${roundedMoney(r.futureValue)} — ${stopNote(v) || `about ${roundedMoney(r.interest)} of it is interest`}.`;
}

// The last year's interest in everyday terms, for the results: { when, perDay, perMonth, perYear, text,
// salary }, or null when that year earned less than a dollar a month (nothing to translate) or lost money.
// r is the result in the dollars shown, so it is after tax and fees, and in today's dollars when that
// toggle is on. A partial final year is scaled up to a full year so the rates stay comparable.
export function everydayEarnings(v, r) {
  const rows = r.years;
  const last = rows[rows.length - 1];
  if (!last) return null;
  const span = last.year - (rows.length > 1 ? rows[rows.length - 2].year : 0);
  if (!(span > 0) || !(last.interest > 0)) return null;
  const perYear = last.interest / span;
  const perMonth = perYear / 12;
  const perDay = perYear / 365;
  if (perMonth < 1) return null;
  const when = hasAge(v) ? `age ${ageLabel(v.age, last.year)}` : `year ${yearLabel(last.year)}`;
  const day =
    perDay >= 1
      ? `about ${usd.format(Math.round(perDay))} a day`
      : `about ${Math.max(1, Math.round(perDay * 100))}\u00a2 a day`;
  const salary = perYear >= 1000 ? roundedMoney(perYear) : usd.format(Math.round(perYear));
  return {
    when,
    perDay,
    perMonth,
    perYear,
    salary,
    text: `By ${when}, your money earns ${day} while you sleep (${usd.format(Math.round(perMonth))} a month).`,
    salaryText: `That's like a ${salary}-a-year income from your savings.`,
  };
}

// First year in which the interest earned that year passes what was put in that year, counting only
// years inside the contribution period (payMonths); null if it never does. A year with nothing put in
// is not a crossover.
export function yearlyCrossover(rows, payMonths) {
  const hit = rows.find(
    (y) =>
      Math.round(y.year * 12) <= payMonths && y.contributions > 0 && y.interest > y.contributions,
  );
  return hit ? hit.year : null;
}

// The results header's crossover lines for the years r (already in the chosen dollars): the year
// interest starts to beat what you add, plus the year total interest passes total contributed.
// Empty when nothing is being contributed.
export function crossoverNote(v, r) {
  const pay = contributionMonths(v);
  if (!contributes(v) || pay === 0) return [];
  const yearly = yearlyCrossover(r.years, pay);
  const total = r.years.find((y) => y.totalInterest > y.totalContributed)?.year ?? null;
  const totalLine =
    total === null ? [] : [`Total interest passes total contributed in year ${yearLabel(total)}.`];
  if (yearly !== null)
    return [
      yearly === 1
        ? 'From year 1, your money earns more than you add.'
        : `In year ${yearLabel(yearly)}, your money starts earning more than you add.`,
      ...totalLine,
    ];
  if (pay < termMonths(v))
    return [
      `Interest never passes what you add before contributions stop after ${pay % 12 === 0 ? `year ${pay / 12}` : monthsText(pay)}.`,
      ...totalLine,
    ];
  // Contributions run the whole term: look further out, with contributions running that long too.
  const longRun = simulateCompound({
    ...v,
    years: MAX_YEARS,
    months: 0,
    contributeYears: null,
    contributeMonths: 0,
  });
  const years = (v.basis === 'today' ? inTodaysDollars(longRun, v.inflation) : longRun).years;
  const later = yearlyCrossover(years, MAX_YEARS * 12);
  if (later === null) return ["With these inputs, interest doesn't pass what you add in any year."];
  return [
    `Not within ${monthsText(termMonths(v))}: your money isn't yet earning more than you add.`,
    `It would take ${monthsText(Math.round(later * 12) - termMonths(v))} more (year ${yearLabel(later)}).`,
  ];
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Year-end balance, with year 0 being the starting balance.
const balanceAt = (v, r, year) => (year === 0 ? v.start : r.years[year - 1].balance);

// The balance passes each doubling milestone (100,000, 200,000, 400,000 ...) in a given year.
// A small final balance starts the ladder lower so there is always something to show.
export function doublingMilestones(v, r) {
  const final = r.futureValue;
  const base = [100000, 10000, 1000].find((b) => final >= b);
  if (!base) return [];
  const out = [];
  let prev = 0;
  for (let amount = base; amount <= final; amount *= 2) {
    if (v.start >= amount) continue;
    const year = r.years.find((y) => y.balance >= amount).year;
    out.push({ amount, year, after: year - prev });
    prev = year;
  }
  return out;
}

// What the starting balance is worth today after the tax a sale or withdrawal would trigger: the
// base the doubling markers count from. A tax-deferred account loses the tax rate; the rest are
// worth what was put in (a taxable stock account has no gain yet).
export function doublingBase(v) {
  return v.accountType === 'deferred' ? v.start * (1 - (v.taxRate ?? 0) / 100) : v.start;
}

// The years at which the balance first reaches 2x, 4x, 8x ... base, between year-ends on a log scale
// (growth is steady, so the straight line between two year-ends on a log axis is the right one).
// rows are year rows in the dollars shown; year 0 is the base itself. Returns [{ multiple, amount,
// year }] for each multiple reached within the rows; empty when base is not positive.
export function doublingPoints(rows, base) {
  const out = [];
  if (!(base > 0) || !rows.length) return out;
  let i = 0;
  for (let multiple = 2; multiple <= 2 ** 40; multiple *= 2) {
    const amount = base * multiple;
    while (i < rows.length && rows[i].balance < amount) i++;
    if (i >= rows.length) break;
    // The year-end before the crossing is below the target by construction (year 0 is the base).
    const prevYear = i ? rows[i - 1].year : 0;
    const prev = i ? rows[i - 1].balance : base;
    const t = prev > 0 ? Math.log(amount / prev) / Math.log(rows[i].balance / prev) : 1;
    out.push({ multiple, amount, year: prevYear + t * (rows[i].year - prevYear) });
  }
  return out;
}

// The doubling markers for the chart and list: { base, points, next, empty } where next is the first
// doubling past the term ({ multiple, year }), or null when none comes within MAX_YEARS or the
// stated return never gets there. points is empty and empty is the one line to show instead for a
// $0 start, a return of nothing or less, or no doubling within the term. r is the result in the dollars shown.
export function doublingPlan(v, r) {
  const base = doublingBase(v);
  const grows = yearsToDouble(v) !== null;
  const points = grows ? doublingPoints(r.years, base) : [];
  let next = null;
  let empty = null;
  if (!(base > 0)) empty = 'Enter a starting balance to see when it doubles.';
  else if (!grows)
    empty = "Your balance doesn't double: the return after tax, fees or inflation is zero or less.";
  else if (!points.length)
    empty = `Your starting balance doesn't double within ${monthsText(termMonths(v))}.`;
  if (!empty) {
    const longRun = simulateCompound({ ...v, years: MAX_YEARS, months: 0 });
    const years = (v.basis === 'today' ? inTodaysDollars(longRun, v.inflation) : longRun).years;
    const later = doublingPoints(years, base);
    const hit = later[points.length];
    if (hit) next = { multiple: hit.multiple, year: hit.year };
  }
  return { base, points: empty ? [] : points, next, empty };
}

// The four "why compounding is so powerful" points, built from the live inputs. Each is
// { id, title, text } in plain English; a point that does not apply to the inputs is left out.
export function compoundingExplainer(v, r) {
  const points = [];
  const first = r.years[0];
  const last = r.years[r.years.length - 1];
  points.push({
    id: 'interest-on-interest',
    title: 'Interest earns interest',
    text:
      v.rate > 0
        ? `In year 1 your money earns ${roundedMoney(first.interest)}. By year ${yearLabel(last.year)} it earns ${roundedMoney(last.interest)} in a single year, because it is paid on a much bigger balance. Each year's growth is paid on everything that came before, so growth speeds up instead of staying level.`
        : 'At a 0% return nothing grows on its own: your balance is only what you put in. Raise the return to see interest start earning interest.',
  });
  if (v.rate > 0) {
    // The rate the model actually compounds at: after tax, and after inflation in today's dollars.
    const afterTax = v.rate * (1 - interestTax(v) / 100) - (v.fee ?? 0);
    let eff =
      v.basis === 'today' ? ((1 + afterTax / 100) / (1 + v.inflation / 100) - 1) * 100 : afterTax;
    // A taxable stock account's tax comes off dividends and the final gain: use the rate that doubles
    // the balance in the time the simulation takes.
    if (stocksTaxed(v)) {
      const years = yearsToDouble(v);
      eff = years === null ? Math.min(eff, 0) : (2 ** (1 / years) - 1) * 100;
    }
    const pct = (n) => String(Math.round(n * 100) / 100);
    const adjusts = [
      (interestTax(v) > 0 || stocksTaxed(v)) && 'tax',
      v.fee > 0 && 'fees',
      v.basis === 'today' && 'inflation',
    ].filter(Boolean);
    const used =
      eff === v.rate
        ? `${pct(v.rate)}%`
        : `${pct(eff)}% (your ${pct(v.rate)}% return after ${adjusts.join(' and ')})`;
    const intro =
      'Divide 72 by the return and you get roughly how many years it takes money to double';
    if (eff > 0) {
      const doubling = 72 / eff;
      const shown = doubling >= 10 ? String(Math.round(doubling)) : doubling.toFixed(1);
      points.push({
        id: 'rule-of-72',
        title: 'The Rule of 72',
        text: `${intro}: 72 ÷ ${pct(eff)} ≈ ${shown} years. At ${used} your money doubles about every ${shown} years, and each doubling is bigger than the last.`,
      });
    } else {
      points.push({
        id: 'rule-of-72',
        title: 'The Rule of 72',
        text: `${intro}. After ${adjusts.join(' and ')}, your ${pct(v.rate)}% return grows your money at ${pct(eff)}% a year, so it never doubles.`,
      });
    }
  }
  const lastN = Math.floor(termMonths(v) / 36);
  if (lastN >= 1 && v.rate > 0) {
    // Split on a whole-year boundary, so a term with extra months puts them in the last stretch.
    const firstN = Math.floor(termMonths(v) / 12) - lastN;
    const lastSpan = termMonths(v) - 12 * firstN;
    const early = balanceAt(v, r, firstN);
    const late = last.balance - early;
    const lateStop =
      contributionMonths(v) <= 12 * firstN && contributes(v) ? ' with no new contributions' : '';
    points.push({
      id: 'back-loaded',
      title: 'The payoff comes late',
      text: `Your last ${monthsText(lastSpan)} add about ${roundedMoney(late)}${lateStop}, ${late > early ? 'more than' : 'compared with'} the ${roundedMoney(early)} your first ${plural(firstN, 'year')} built. The money you invest early does the most work, because it has the most time left to compound.`,
    });
  }
  const milestones = doublingMilestones(v, r);
  if (milestones.length > 1) {
    const faster = milestones.slice(1).every((m, i) => m.after < milestones[i].after);
    const steps = milestones.map(
      (m, i) =>
        `${roundedMoney(m.amount)} in year ${m.year}${i > 0 ? ` (${plural(m.after, 'year')} after the last)` : v.start > 0 ? ` (${plural(m.after, 'year')} from your ${roundedMoney(v.start)} start)` : ''}`,
    );
    points.push({
      id: 'milestones',
      title: faster ? 'Each doubling comes faster' : 'When your balance doubles',
      text: `Your balance passes ${steps.join(', then ')}. ${faster ? 'After the first, each doubling takes fewer years than the one before it, because growth starts to outweigh what you contribute.' : ''}`.trim(),
    });
  }
  return points;
}

// Only values that differ from the defaults are written, so links stay short. Contribute for is written unless the link is already default for both it and Years (the decoder reads an absent value as the whole term), even when it equals Years, so a link keeps the plan if Years is edited later.
export function encodeCompound(v) {
  const d = compoundDefaults();
  const p = new URLSearchParams();
  for (const f of COMPOUND_FIELDS) {
    if (v[f.id] == null || Number.isNaN(v[f.id])) continue;
    if (f.id === 'contributeMonths') continue;
    if (f.id === 'contributeYears') {
      const held = contributionMonths(v);
      if (held !== d.contributeYears * 12 + d.contributeMonths || termMonths(v) !== termMonths(d)) {
        p.set(f.id, String(Math.floor(held / 12)));
        if (held % 12) p.set('contributeMonths', String(held % 12));
      }
      continue;
    }
    if (v[f.id] !== d[f.id]) p.set(f.id, String(v[f.id]));
  }
  return p.toString();
}

// Anything absent, unknown or unreadable falls back to the default. Never throws.
export function decodeCompound(text) {
  const v = compoundDefaults();
  let p;
  try {
    p = new URLSearchParams(String(text ?? '').replace(/^[#?]/, ''));
  } catch {
    return v;
  }
  for (const f of COMPOUND_FIELDS) {
    if (!p.has(f.id) || f.id === 'contributeYears' || f.id === 'contributeMonths') continue;
    const raw = p.get(f.id);
    if (f.kind === 'choice') {
      if (f.options.some((o) => o.value === raw)) v[f.id] = raw;
      continue;
    }
    const n = parseNumber(raw);
    const lim = LIMITS[f.id];
    if (f.id === 'months' && !(Number.isInteger(n) && n <= 11)) continue;
    if (f.kind === 'age' && !Number.isInteger(n)) continue;
    if (Number.isFinite(n) && n >= (lim ? lim.min : 0) && !(lim && n > lim.max)) v[f.id] = n;
  }
  // A term of zero has nothing to calculate; fall back to the default term.
  if (termMonths(v) < 1) {
    v.years = compoundDefaults().years;
    v.months = 0;
  }
  // Absent means "as long as the term"; a value past it is held to it.
  const given = parseNumber(p.get('contributeYears'));
  const givenMonths = parseNumber(p.get('contributeMonths'));
  const pay =
    Number.isInteger(given) && given >= 0
      ? given * 12 +
        (Number.isInteger(givenMonths) && givenMonths >= 0 && givenMonths <= 11 ? givenMonths : 0)
      : Infinity;
  const held = Math.min(pay, termMonths(v));
  v.contributeYears = Math.floor(held / 12);
  v.contributeMonths = held % 12;
  return v;
}
