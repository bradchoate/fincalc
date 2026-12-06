// Page script for the compound interest calculator.
import { faqCard } from './compound-faq.js';
import {
  compareChartHtml,
  compoundChartHtml,
  compoundPlot,
  compoundTip,
  crossoverYear,
  stopYear,
} from './compound-chart.js';
import { PLAY_MS, balanceAt, milestones } from './compound-play.js';
import { CARD_H, CARD_W, cardSvg, shareCard, shareLink } from './compound-share.js';
import { groupWhileTyping } from './grouping.js';
import { csvFilename, tableCsv } from './export.js';
import { groupAmount } from './mortgage.js';
import { spinPaths, spinSummary, spinSummaryHtml } from './compound-spin.js';
import { CORE } from './retire-inputs.js';
import { retirementLink } from './retire-link.js';
import {
  contribUnit,
  contributes,
  contributionPhrase,
  yearsCaption,
  crossoverNote,
  yearlyCrossover,
  COMPOUND_FIELDS,
  balanceBreakdown,
  LIMITS,
  limitText,
  advancedChanged,
  choiceEffects,
  frequencyLabel,
  interestTax,
  contributionMonths,
  monthsText,
  termMonths,
  yearLabel,
  ageLabel,
  hasAge,
  COMPOUND_INPUTS_KEY,
  COMPOUND_PRESETS,
  HABIT_PRESETS,
  habitHook,
  compoundDefaults,
  compoundingExplainer,
  decodeCompound,
  doubleTileText,
  doublingPlan,
  everydayEarnings,
  encodeCompound,
  compareStartingLater,
  effectiveAnnualRate,
  feeEffect,
  growthRates,
  headline,
  inTodaysDollars,
  invalidCompound,
  leverTable,
  parseNumber,
  roundedMoney,
  returnRange,
  marketSimulation,
  simulateCompound,
  solveGoal,
  goalHero,
  goalMode,
  GOAL_STARTER,
  withdrawsOn,
  WAIT_CHOICES,
  MAX_YEARS,
  SLIDER_STEPS,
  sliderPos,
  sliderValue,
} from './compound.js';

const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});
const money = (n) => usd.format(Math.round(n) === 0 ? 0 : n);

const form = document.getElementById('compound-inputs');
const hero = document.getElementById('compound-hero');
const out = document.getElementById('compound-results');
const explainer = document.getElementById('compound-explainer');
const explainerBody = document.getElementById('compound-explainer-body');
const message = document.getElementById('compound-message');
const group = form.querySelector('fieldset');

// On wide screens the headline sits above the results so it stays in view; on narrow screens it
// comes first on the page, ahead of the inputs (same as the mortgage page).
const layout = document.getElementById('compound-layout');
const resultsCol = document.getElementById('compound-results-col');
const wide = window.matchMedia('(min-width: 900px)');
const placeHero = () => (wide.matches ? resultsCol : layout).prepend(hero);
wide.addEventListener('change', placeHero);
placeHero();

const sliders = {};
const inputs = {};
// Moves a slider to a typed value; a value outside its range pins the thumb at the end and says so.
function setSlider(f, n) {
  const s = sliders[f.id];
  s.value = sliderPos(f, n);
  const over = n > f.slider.max,
    under = n < f.slider.min;
  s.classList.toggle('out-of-range', over || under);
  s.title =
    over || under
      ? `The value is ${over ? 'above' : 'below'} this slider's range (${f.slider.min}–${f.slider.max}); the slider is held at its end.`
      : '';
  s.setAttribute(
    'aria-valuetext',
    over || under ? `${n}, ${over ? 'above' : 'below'} the slider range` : String(n),
  );
}
// The five inputs everyone needs sit in the group; the rest go in a Fine-tune drawer, under four headings.
const FINE_TUNE_GROUPS = [
  {
    title: 'Contributions',
    ids: ['annual', 'annualStepUp', 'contributeYears', 'contributeMonths', 'stepUp', 'timing'],
  },
  {
    title: 'Withdrawals',
    ids: [
      'withdrawMode',
      'withdrawal',
      'withdrawPercent',
      'withdrawFreq',
      'withdrawFrom',
      'withdrawStep',
    ],
  },
  { title: 'Return & risk', ids: ['rateBasis', 'variance', 'volatility', 'frequency', 'target'] },
  { title: 'Tax & fees', ids: ['accountType', 'taxRate', 'fee', 'inflation', 'basis'] },
];
const FINE_TUNE_SUMMARY =
  'Contribution length and step-up, withdrawals, return range, compounding, tax, fees, inflation';
const advanced = document.createElement('details');
advanced.className = 'm-advanced';
advanced.innerHTML =
  '<summary><span class="m-group-title">Fine-tune</span> <span class="m-badge" id="compound-advanced-badge" hidden></span> <span class="m-group-summary"></span></summary>';
const advancedBadge = advanced.querySelector('#compound-advanced-badge');
const advancedSummary = advanced.querySelector('summary');
const advancedText = advanced.querySelector('.m-group-summary');
const fineSections = new Map();
for (const g of FINE_TUNE_GROUPS) {
  const section = document.createElement('div');
  section.className = 'm-fine-group';
  section.innerHTML = `<h3 class="m-fine-title">${g.title} <span class="m-badge m-fine-count" hidden></span></h3>`;
  advanced.append(section);
  fineSections.set(g, section);
}
const resetFine = document.createElement('button');
resetFine.type = 'button';
resetFine.className = 'ghost m-fine-reset';
resetFine.textContent = 'Reset these';
resetFine.title =
  'Put every Fine-tune setting back to its default; the five inputs above stay as they are.';
resetFine.hidden = true;
advanced.append(resetFine);
const fineSectionOf = (id) => fineSections.get(FINE_TUNE_GROUPS.find((g) => g.ids.includes(id)));
group.append(advanced);
// "Contribute for" follows the term (Years and Months) until the user sets it shorter; it never runs past it.
let follow = true;
for (const f of COMPOUND_FIELDS) {
  const label = document.createElement('label');
  label.className = 'field';
  const text = document.createElement('span');
  text.textContent = f.label;
  let input;
  if (f.kind === 'choice') {
    input = document.createElement('select');
    for (const o of f.options) input.add(new Option(o.label, o.value));
  } else {
    input = document.createElement('input');
    input.type = 'text';
    input.inputMode = 'decimal';
  }
  input.name = f.id;
  input.id = `field-${f.id}`;
  label.append(text, input);
  inputs[f.id] = input;
  const curved = Boolean(f.slider?.curve);
  const show = (n) => (f.kind === 'money' ? usd.format(n) : String(n));
  if (f.slider) {
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = curved ? 0 : f.slider.min;
    slider.max = curved ? SLIDER_STEPS : f.slider.max;
    slider.step = curved ? 1 : f.slider.step;
    slider.id = `slider-${f.id}`;
    slider.setAttribute('aria-label', `${f.label} slider`);
    slider.addEventListener('input', () => {
      input.value = show(sliderValue(f, slider.value));
      if (f.id === 'contributeYears') markFollow();
      render();
      persist();
    });
    label.append(slider);
    sliders[f.id] = slider;
  }
  if (f.kind === 'money') {
    groupWhileTyping(input);
    input.addEventListener('focus', () => {
      const n = parseNumber(input.value);
      if (Number.isFinite(n)) input.value = groupAmount(String(n));
    });
    input.addEventListener('blur', () => {
      const n = parseNumber(input.value);
      if (Number.isFinite(n)) input.value = usd.format(n);
    });
  }
  if (f.hint) {
    const tip = document.createElement('span');
    tip.className = 'hint-text';
    tip.id = `hint-${f.id}`;
    tip.textContent = f.hint;
    const hint = document.createElement('button');
    hint.type = 'button';
    hint.className = 'hint';
    hint.textContent = '?';
    hint.setAttribute('aria-label', `Help: ${f.label}`);
    hint.setAttribute('aria-expanded', 'false');
    hint.setAttribute('aria-controls', tip.id);
    hint.addEventListener('click', (e) => {
      e.preventDefault();
      hint.setAttribute('aria-expanded', String(tip.classList.toggle('open')));
    });
    text.append(' ', hint);
    input.setAttribute('aria-describedby', tip.id);
    label.append(tip);
  }
  if (f.advanced) fineSectionOf(f.id).append(label);
  else group.insertBefore(label, advanced);
}

// The mode toggle ("What will I have?" / "What do I need?") sits at the top of the inputs. The mode field's own
// select stays (hidden) as the one place the value lives, so it persists and shares like any other input.
const modeField = inputs.mode.closest('.field');
modeField.hidden = true;
const modeToggle = document.createElement('div');
modeToggle.className = 'm-toggle m-mode';
modeToggle.setAttribute('role', 'group');
modeToggle.setAttribute('aria-label', 'What the calculator works out');
for (const o of COMPOUND_FIELDS.find((x) => x.id === 'mode').options) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = o.label;
  b.dataset.mode = o.value;
  b.addEventListener('click', () => {
    if (inputs.mode.value === o.value) return;
    inputs.mode.value = o.value;
    // Switching to "What do I need?" with no target yet starts from a round one, so there is an answer to see.
    if (o.value === 'need' && !(parseNumber(inputs.target.value) > 0)) {
      inputs.target.value = usd.format(GOAL_STARTER);
      setSlider(
        COMPOUND_FIELDS.find((x) => x.id === 'target'),
        GOAL_STARTER,
      );
    }
    render();
    persist();
    say('');
    modeToggle.querySelector(`[data-mode="${o.value}"]`).focus();
  });
  modeToggle.append(b);
}
group.querySelector('legend').after(modeToggle);
// Target balance lives in Fine-tune, and moves up beside Contribution while "What do I need?" is on.
const targetField = inputs.target.closest('.field');
const targetLabel = COMPOUND_FIELDS.find((x) => x.id === 'target').label;
const targetCaption = targetField.querySelector(':scope > span').firstChild;
const targetHome = document.createComment('target');
targetField.before(targetHome);
function syncMode(v) {
  const need = goalMode(v);
  for (const b of modeToggle.children)
    b.setAttribute('aria-pressed', String(b.dataset.mode === v.mode));
  targetCaption.textContent = need ? 'Target balance' : 'Target balance (optional)';
  if (need && targetField.parentElement === targetHome.parentElement)
    inputs.monthly.closest('.field').before(targetField);
  else if (!need && targetField.parentElement !== targetHome.parentElement)
    targetHome.after(targetField);
}

// Until age: the end of the term as an age, kept in step with Years and Months. It exists only while Your age
// is set; typing a valid one sets Years (and clears Months), and an unusable one leaves the term alone.
const until = document.createElement('input');
const untilField = document.createElement('label');
{
  untilField.className = 'field m-until';
  const text = document.createElement('span');
  text.textContent = 'Until age';
  until.type = 'text';
  until.inputMode = 'decimal';
  until.id = 'field-untilAge';
  until.name = 'untilAge';
  untilField.append(text, until);
  inputs.age.parentElement.after(untilField);
  untilField.hidden = true;
  until.addEventListener('input', () => {
    const n = parseNumber(until.value);
    const a = parseNumber(inputs.age.value);
    if (!Number.isInteger(n) || !Number.isInteger(a) || n <= a || n - a > MAX_YEARS) return;
    inputs.years.value = n - a;
    inputs.months.value = 0;
  });
}
// Shows the end age for the current term, or hides the box when no age is set. A box being typed in is left alone.
function syncUntil() {
  const a = parseNumber(inputs.age.value);
  const on = Number.isInteger(a);
  untilField.hidden = !on;
  if (!on) {
    until.value = '';
    return;
  }
  if (document.activeElement === until) return;
  const y = num(inputs.years);
  const m = num(inputs.months) || 0;
  until.value = Number.isFinite(y) ? String(Math.round((a + y + m / 12) * 10) / 10) : '';
}

// The contribution period sits inline after the Contribution amount, so it is seen without opening Advanced.
// One field then holds two controls, so it cannot stay a <label>: each control is named on its own, and the
// period's help text moves inside the amount's, behind the one "?".
{
  const amount = inputs.monthly;
  const freq = inputs.contribFrequency;
  const own = freq.parentElement;
  const field = document.createElement('div');
  field.className = 'field m-field-pair';
  const wrapper = amount.parentElement;
  field.append(...wrapper.childNodes);
  wrapper.replaceWith(field);
  const caption = field.querySelector(':scope > span');
  const name = document.createElement('label');
  name.htmlFor = amount.id;
  name.textContent = caption.firstChild.textContent;
  caption.firstChild.replaceWith(name);
  amount.setAttribute('aria-label', 'Contribution');
  freq.setAttribute('aria-label', 'Contribution frequency');
  const pair = document.createElement('div');
  pair.className = 'm-amount-freq';
  amount.before(pair);
  pair.append(amount, freq);
  const help = own.querySelector('.hint-text');
  help.className = 'm-hint-more';
  field.querySelector('.hint-text').append(help);
  own.remove();
}

// Years and Months share one row, `[30] yr [0] mo`, with the Years slider beneath. Each box keeps its own
// id, name and URL parameter; Months' help text moves behind the one "?".
{
  const years = inputs.years;
  const months = inputs.months;
  const own = months.parentElement;
  const field = document.createElement('div');
  field.className = 'field m-field-pair';
  const wrapper = years.parentElement;
  field.append(...wrapper.childNodes);
  wrapper.replaceWith(field);
  const caption = field.querySelector(':scope > span');
  const name = document.createElement('label');
  name.htmlFor = years.id;
  name.textContent = 'Term';
  caption.firstChild.replaceWith(name);
  years.setAttribute('aria-label', 'Years');
  months.setAttribute('aria-label', 'Months');
  const unit = (t) => {
    const s = document.createElement('span');
    s.className = 'm-unit';
    s.setAttribute('aria-hidden', 'true');
    s.textContent = t;
    return s;
  };
  const pair = document.createElement('div');
  pair.className = 'm-amount-freq m-term';
  years.before(pair);
  pair.append(years, unit('yr'), months, unit('mo'));
  const help = own.querySelector('.hint-text');
  help.className = 'm-hint-more';
  field.querySelector('.hint-text').append(help);
  own.remove();
}

// A box read as a number; a half-typed one is NaN, and a blank months box counts as 0 in the term arithmetic.
const num = (el) => parseNumber(el.value);

function markFollow() {
  const n = num(inputs.contributeYears) * 12 + (num(inputs.contributeMonths) || 0);
  const t = num(inputs.years) * 12 + (num(inputs.months) || 0);
  if (Number.isFinite(n) && Number.isFinite(t)) follow = n >= t;
}
inputs.contributeYears.addEventListener('input', markFollow);
inputs.contributeMonths.addEventListener('input', markFollow);

// Keeps the Contribute for boxes and slider in line with the term (following it, or held down to it).
function syncContribute() {
  const y = num(inputs.years);
  if (!Number.isFinite(y)) return;
  const m = num(inputs.months) || 0;
  const n = num(inputs.contributeYears) * 12 + (num(inputs.contributeMonths) || 0);
  if (follow || n > y * 12 + m) {
    inputs.contributeYears.value = y;
    inputs.contributeMonths.value = m;
    setSlider(
      COMPOUND_FIELDS.find((x) => x.id === 'contributeYears'),
      y,
    );
  }
  sliders.contributeYears.max = Math.max(1, Math.min(y, MAX_YEARS));
}

function values() {
  const v = {};
  for (const f of COMPOUND_FIELDS)
    v[f.id] =
      f.kind === 'choice'
        ? inputs[f.id].value
        : f.kind === 'age' && inputs[f.id].value.trim() === ''
          ? null
          : parseNumber(inputs[f.id].value);
  return v;
}

function writeValues(v) {
  for (const f of COMPOUND_FIELDS) {
    inputs[f.id].value = f.kind === 'money' ? usd.format(v[f.id]) : (v[f.id] ?? '');
    const s = sliders[f.id];
    if (s) setSlider(f, v[f.id]);
  }
  follow = v.contributeYears * 12 + v.contributeMonths >= termMonths(v);
}

const presets = document.getElementById('compound-presets');
const habits = document.getElementById('compound-habits');
const habitHookEl = document.getElementById('compound-habit-hook');
const applyPreset = (p) => {
  cleared = null;
  const next = { ...values(), ...p.values };
  if ('years' in p.values) next.months = 0;
  if ('contributeYears' in p.values) next.contributeMonths = 0;
  if (follow && !('contributeYears' in p.values)) {
    next.contributeYears = next.years;
    next.contributeMonths = next.months;
  }
  writeValues(next);
  render();
  persist();
  say('');
};
for (const [list, host] of [
  [COMPOUND_PRESETS, presets],
  [HABIT_PRESETS, habits],
]) {
  for (const p of list) {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', p.label);
    const name = document.createElement('span');
    name.className = 'm-preset-name';
    name.textContent = p.name;
    b.append(name);
    if (p.detail) {
      const detail = document.createElement('span');
      detail.className = 'm-preset-detail';
      detail.textContent = p.detail;
      b.append(detail);
    }
    b.dataset.preset = p.id;
    b.addEventListener('click', () => applyPreset(p));
    host.append(b);
  }
}
const allPresets = [...COMPOUND_PRESETS, ...HABIT_PRESETS];
// The inputs as Reset left them: the defaults match the Retirement example, but after a Reset no chip shows as picked
// until an input changes or a chip is clicked.
let cleared = null;

// The three answers to "what would it take to reach the target?"; empty when no target is set.
function goalPanel(v, g, unit) {
  if (!g) return '';
  const yrs = (n) => `${n} year${n === 1 ? '' : 's'}`;
  const gap = g.met
    ? `Your plan as entered already reaches it, ending at ${money(g.current)}.`
    : `Your plan as entered ends at ${money(g.current)}, ${money(g.target - g.current)} short.`;
  const monthly = {
    ok: `<strong>${money(Math.ceil(g.monthly.value))} ${contribUnit(v)}</strong>`,
    already: '<strong>Nothing more</strong>',
    none: '<strong>Not enough</strong>',
  }[g.monthly.status];
  const monthlyNote = {
    ok: `instead of ${money(v.monthly)}${v.stepUp > 0 ? ' (the yearly increase still applies)' : ''}`,
    already: 'your starting balance alone grows to the target',
    none:
      contributionMonths(v) === 0
        ? 'you contribute for 0 months, so the contribution changes nothing'
        : 'no contribution amount reaches it in this time',
  }[g.monthly.status];
  const years =
    g.years.status === 'ok'
      ? `<strong>${yrs(g.years.value)}</strong>`
      : '<strong>Not in 100 years</strong>';
  const yearsNote =
    g.years.status === 'ok'
      ? `instead of ${monthsText(termMonths(v))}${contributionMonths(v) < termMonths(v) ? '; contributions still stop when they do now' : ''}`
      : 'at this return and contribution';
  const rate = {
    ok: `<strong>${g.rate.value}% a year</strong>`,
    already: `<strong>Any return</strong>`,
    none: '<strong>Not reachable</strong>',
  }[g.rate.status];
  const rateNote = {
    ok: `instead of ${v.rate}%`,
    already: `even at ${g.rate.value}%, the lowest the page accepts`,
    none: `even at ${LIMITS.rate.max}%, the highest the page accepts`,
  }[g.rate.status];
  return `<div class="m-panelbox m-goal" id="compound-goal"><h3>Reaching ${money(g.target)}${unit}</h3>
    <p>${gap} Changing one thing at a time and leaving the rest as entered, you would need:</p>
    <div class="m-tiles">
      <div class="m-tile"><h3>Contribution ${contribUnit(v)}</h3><p class="m-big">${monthly}</p><p>${monthlyNote}</p></div>
      <div class="m-tile"><h3>Time</h3><p class="m-big">${years}</p><p>${yearsNote}</p></div>
      <div class="m-tile"><h3>Annual return</h3><p class="m-big">${rate}</p><p>${rateNote}</p></div>
    </div></div>`;
}

// What the effective rate shrinks to after tax and, in today's dollars, after inflation.
function rateBreakdown(v) {
  const g = growthRates(v);
  const parts = [];
  if (interestTax(v) > 0) parts.push(`<strong>${g.afterTax.toFixed(2)}%</strong> after tax`);
  if (g.real !== null) parts.push(`<strong>${g.real.toFixed(2)}%</strong> after inflation`);
  return parts.length ? `, ${parts.join(', ')}` : '';
}

// The age to label the chart and table with: the entered age, or null when none is set.
const ageOf = (v) => (hasAge(v) ? v.age : null);

// The way on to the retirement calculator, carrying the projected balance. That calculator works
// in today's dollars, so the balance is converted whichever basis this page is showing.
function retireCta(v, nominal) {
  const balance = Math.round(inTodaysDollars(nominal, v.inflation).futureValue);
  const href = retirementLink({
    balance,
    retireAge: hasAge(v) ? v.age + termMonths(v) / 12 : null,
  });
  if (!href) return '';
  const most = CORE.find((f) => f.id === 'balance').max;
  const carried =
    balance > most
      ? `Starts with ${money(most)}, the most that calculator takes.`
      : `Starts with ${money(balance)}, your projected balance in today's dollars.`;
  return `<p class="m-strip no-print"><a id="compound-retire-link" href="${href.replace('&', '&amp;')}">Planning to retire? See if your money will last →</a> ${carried}</p>`;
}

// The schedule under the results: one row per year or per month, with a CSV of whatever is showing and a print button.
let schedule = null;
let scheduleView = 'yearly';
let scheduleCsv = '';
function scheduleSection({ r, today, unit, cross, taking, age }) {
  const monthly = scheduleView === 'monthly';
  const rows = monthly ? r.months : r.years;
  const cell = (x) => [
    monthly ? x.month : yearLabel(x.year),
    ...(age === null ? [] : [ageLabel(age, monthly ? x.month / 12 : x.year)]),
    money(x.contributions),
    ...(taking ? [money(x.withdrawals)] : []),
    money(x.interest),
    money(x.totalContributed),
    money(x.totalInterest),
    money(x.balance),
  ];
  return {
    id: `compound-${scheduleView}`,
    rows: rows.map(cell),
    columns: [
      monthly ? 'Month' : 'Year',
      ...(age === null ? [] : ['Age']),
      monthly ? 'Contributed this month' : 'Contributed this year',
      ...(taking ? [monthly ? 'Taken out this month' : 'Taken out this year'] : []),
      monthly ? 'Interest this month' : 'Interest this year',
      'Total contributed',
      today ? 'Growth after inflation' : 'Total interest',
      `Balance${unit}`,
    ],
    crossRow: monthly ? -1 : r.years.findIndex((y) => y.year === cross),
  };
}

function drawSchedule() {
  const host = document.getElementById('compound-schedule');
  const { caption, today, unit, cross, taking, age } = schedule;
  const intCol = (taking ? 3 : 2) + (age === null ? 0 : 1);
  const sec = scheduleSection(schedule);
  const monthly = scheduleView === 'monthly';
  scheduleCsv = tableCsv(sec);
  const body = sec.rows
    .map(
      (row, i) =>
        `<tr${i === sec.crossRow ? ` class="m-cross" aria-label="Year ${yearLabel(cross)}${age === null ? '' : `, age ${ageLabel(age, cross)}`}, the year interest to date passes contributions to date"` : ''}>${row.map((c, j) => `<td${j === intCol ? ' class="m-int"' : j === intCol + 2 ? ' class="m-int m-int-total"' : ''}>${c}</td>`).join('')}</tr>`,
    )
    .join('');
  const heads = sec.columns
    .map(
      (c, j) =>
        `<th scope="col"${j === intCol ? ' class="m-int"' : j === intCol + 2 ? ' class="m-int m-int-total"' : ''}>${c}</th>`,
    )
    .join('');
  const note =
    monthly && schedule.r.months.some((m) => m.interest === 0 && m.balance > 0)
      ? ' Below monthly compounding, interest joins the balance only when each compounding period ends.'
      : '';
  host.innerHTML = `<div class="m-schedule-bar no-print"><div class="m-toggle" role="group" aria-label="Schedule detail"><button type="button" data-view="yearly" aria-pressed="${!monthly}">Yearly</button><button type="button" data-view="monthly" aria-pressed="${monthly}">Monthly</button></div> <button type="button" class="ghost" id="compound-csv">Download table (CSV)</button> <button type="button" class="ghost" id="compound-print">Print&hellip;</button></div>
    <p class="m-table-caption" id="compound-years-caption">${monthly ? caption.replace('Year by year', 'Month by month') : caption}${!monthly && cross ? `. The highlighted row, year ${yearLabel(cross)}${age === null ? '' : ` (age ${ageLabel(age, cross)})`}, is when interest to date first passes contributions to date.` : ''}${note}</p>
    <div class="m-table-wrap"><table class="m-table m-years" aria-labelledby="compound-years-caption"><thead><tr>${heads}</tr></thead><tbody>${body}</tbody></table></div>`;
  for (const b of host.querySelectorAll('[data-view]'))
    b.addEventListener('click', () => {
      scheduleView = b.dataset.view;
      drawSchedule();
      host.querySelector(`[data-view="${scheduleView}"]`).focus();
    });
  host.querySelector('#compound-csv').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([scheduleCsv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = csvFilename(sec);
    a.click();
    URL.revokeObjectURL(url);
  });
  host.querySelector('#compound-print').addEventListener('click', () => window.print());
}

// The inputs as a plain list for the printed page, where the form is hidden.
function printInputs(v) {
  const items = COMPOUND_FIELDS.map((f) => {
    const text =
      f.kind === 'choice'
        ? inputs[f.id].selectedOptions[0].textContent
        : f.kind === 'money'
          ? usd.format(v[f.id])
          : (v[f.id] ?? 'not set');
    return `<li>${f.label}: <strong>${text}</strong></li>`;
  }).join('');
  return `<div class="print-only m-print-inputs"><h3>Your inputs</h3><ul>${items}</ul></div>`;
}

function render() {
  syncContribute();
  syncUntil();
  const v = values();
  let habitOn = null;
  const matching =
    JSON.stringify(v) === cleared
      ? []
      : allPresets.filter((p) => Object.keys(p.values).every((id) => p.values[id] === v[id]));
  // A preset that names only some of another matching preset's inputs is the less specific match, so it stays unselected.
  const specific = (p) =>
    !matching.some(
      (q) =>
        q !== p &&
        Object.keys(p.values).every((id) => id in q.values) &&
        Object.keys(q.values).length > Object.keys(p.values).length,
    );
  for (const b of [...presets.children, ...habits.children]) {
    const p = allPresets.find((x) => x.id === b.dataset.preset);
    const on = matching.includes(p) && specific(p);
    b.setAttribute('aria-pressed', String(on));
    if (on && HABIT_PRESETS.includes(p)) habitOn = p;
  }
  habitHookEl.hidden = true;
  syncMode(v);
  // In "What do I need?" the target sits up with the main inputs, so it is not a hidden Fine-tune change.
  const changed = advancedChanged(v).filter((l) => !(goalMode(v) && l === targetLabel));
  advancedBadge.hidden = !changed.length;
  advancedBadge.textContent = `${changed.length} changed`;
  advancedBadge.title = `Changed from the default: ${changed.join(', ')}`;
  advancedText.textContent = changed.length
    ? `${changed.join(', ')} · changed from the default`
    : FINE_TUNE_SUMMARY;
  advancedSummary.setAttribute(
    'aria-label',
    changed.length ? `Fine-tune, ${changed.length} changed` : 'Fine-tune',
  );
  resetFine.hidden = !changed.length;
  for (const [g, section] of fineSections) {
    let n = 0;
    for (const id of g.ids) {
      const f = COMPOUND_FIELDS.find((x) => x.id === id);
      const on = changed.includes(f.label);
      inputs[id].closest('.field').classList.toggle('m-changed', on);
      if (on) n++;
    }
    const count = section.querySelector('.m-fine-count');
    count.hidden = !n;
    count.textContent = `${n} changed`;
  }
  const bad = invalidCompound(v);
  if (bad.length) {
    stopPlay();
    hero.innerHTML = '';
    explainer.hidden = true;
    out.innerHTML = `<p class="placeholder" role="alert">Enter a valid value for: ${bad
      .map((l) => {
        const f = COMPOUND_FIELDS.find((x) => x.label === l);
        return f && LIMITS[f.id] ? `${l} (${limitText(f.id)})` : l;
      })
      .join(', ')}.</p>`;
    return;
  }
  const nominal = simulateCompound(v);
  const today = v.basis === 'today';
  const r = today ? inTodaysDollars(nominal, v.inflation) : nominal;
  const unit = today ? " (today's dollars)" : '';
  if (habitOn) {
    habitHookEl.textContent = habitHook(habitOn, r.futureValue, today);
    habitHookEl.hidden = false;
  }
  const cross = crossoverYear(r.years);
  const crossoverLines = crossoverNote(v, r);
  const doubleTile = doubleTileText(v);
  const doubling = doublingPlan(v, r);
  const everyday = everydayEarnings(v, r);
  const taking = r.withdrawn > 0;
  const withdrawNote = taking
    ? r.runsOut
      ? `Withdrawals of ${money(r.withdrawn)}${today ? " (today's dollars)" : ''} in all. The balance runs out in year ${r.runsOut.year}, so later withdrawals could not be paid.`
      : `Withdrawals of ${money(r.withdrawn)}${today ? " (today's dollars)" : ''} in all. The balance lasts the full ${v.years} year${v.years === 1 ? '' : 's'}.`
    : withdrawsOn(v)
      ? `No withdrawals are taken: they start in year ${v.withdrawFrom}, after the ${v.years} years shown.`
      : '';
  const headlineEl = document.createElement('p');
  headlineEl.textContent = headline(v, r);
  // Show both dollar bases so Inflation always visibly matters, whichever view the tables and chart use.
  const infl = `${v.inflation}% inflation`;
  const otherDollars = today
    ? `About ${roundedMoney(nominal.futureValue)} in future dollars`
    : `About ${roundedMoney(inTodaysDollars(nominal, v.inflation).futureValue)} in today's dollars (${infl})`;
  const need = goalMode(v) ? goalHero(v, solveGoal(v), money, unit) : null;
  hero.innerHTML = `<div class="m-hero${need ? ' m-hero-goal' : ''}"><p class="m-hero-label">${need ? need.label : `Future value after ${monthsText(termMonths(v))}${unit}`}</p><p class="m-hero-figure"><span>${need ? need.figure : money(r.futureValue)}</span></p>${need ? `<p class="m-hero-sub" id="compound-goal-gap"><strong>${need.sub}</strong></p>` : ''}${
    crossoverLines.length
      ? `<p class="m-hero-sub m-hero-cross" id="compound-crossover"><strong>${crossoverLines[0]}</strong>${crossoverLines
          .slice(1)
          .map((l) => `<br>${l}`)
          .join('')}</p>`
      : ''
  }<p class="m-hero-sub">${headlineEl.innerHTML}</p>${everyday ? `<p class="m-hero-sub" id="compound-everyday">${everyday.text} ${everyday.salaryText}${today ? " (today's dollars)" : ''}</p>` : ''}<p class="m-hero-sub" id="compound-other-dollars">${otherDollars}</p><p class="m-hero-sub" id="compound-effective-rate">Effective annual rate: <strong>${effectiveAnnualRate(v).toFixed(2)}%</strong>${v.rateBasis === 'nominal' ? ` (from a ${v.rate}% nominal rate)` : ''}${rateBreakdown(v)}</p>${withdrawNote ? `<p class="m-hero-sub" id="compound-withdrawals">${withdrawNote}</p>` : ''}</div>`;
  const fx = choiceEffects(v, r, today ? v.inflation : null);
  const sign = (n) => `${n < 0 ? '−' : '+'}${money(Math.abs(n))}`;
  const effectRow = (name, now, other, e) =>
    `<tr><th scope="row">${name}</th><td>${now}</td><td>${other}</td><td>${money(e.futureValue)}</td><td>${sign(-e.gap)}</td></tr>`;
  const fee = feeEffect(v, r, today ? v.inflation : null);
  const feeRow = fee
    ? `<tr><th scope="row">Annual fees</th><td>${v.fee}% a year</td><td>No fees</td><td>${money(fee.futureValue)}</td><td>${sign(fee.gap)}</td></tr>`
    : '';
  const feeNote = fee
    ? `<p class="m-strip" id="compound-fees">With ${v.fee}% annual fees the balance after ${monthsText(termMonths(v))} is <strong>${money(r.futureValue)}</strong>${unit}, <strong>${money(fee.gap)}</strong> less than the ${money(fee.futureValue)} you would have with no fees. Fees charged along the way total ${money(fee.paid)}${unit}; the rest of the gap is the growth that money would have earned.</p>`
    : '';
  const range = returnRange(v);
  const rangeNote = range
    ? `<p class="m-strip" id="compound-range">At a return of ${range.lowRate}% to ${range.highRate}% (${v.rate}% ± ${v.variance} points), the balance after ${monthsText(termMonths(v))} lands between <strong>${money(range.low.futureValue)}</strong> and <strong>${money(range.high.futureValue)}</strong>${unit}, with ${money(r.futureValue)} at ${v.rate}%. The shaded band on the chart shows that range.</p>`
    : '';
  const sim = marketSimulation(v);
  const spinNow = spin && spin.key === JSON.stringify(v) ? spin : null;
  const simNote = sim
    ? `<p class="m-strip" id="compound-sim">With returns that swing ${sim.volatility} points a year around ${v.rate}% (${sim.runs.toLocaleString('en-US')} simulated market histories), the balance after ${monthsText(termMonths(v))} is <strong>${money(sim.midBalance)}</strong> in the middle. Nine in ten histories end above <strong>${money(sim.lowBalance)}</strong> and one in ten ends above <strong>${money(sim.highBalance)}</strong>${unit}. The shaded band on the chart runs from the 10th to the 90th percentile.</p>`
    : '';
  const goal = goalPanel(v, solveGoal(v), unit);
  const levers = leverTable(v);
  const leverRows = levers.rows
    .map(
      (l) =>
        `<tr><th scope="row">${l.label}</th><td>${money(l.balance)}</td><td>${l.gain >= 0 ? '+' : ''}${money(l.gain)}</td><td>+${money(l.extra)}</td></tr>`,
    )
    .join('');
  const bd = balanceBreakdown(v, today ? v.inflation : null);
  const parts = [
    ['Starting balance', bd.start, 1],
    [bd.withdrawn ? 'Contributions, net of withdrawals' : 'Contributions', bd.contributions, 2],
    ['Interest on starting balance', bd.startInterest, 3],
    ['Interest on contributions', bd.contributionInterest, 4],
  ];
  const barOk = parts.every(([, n]) => n >= -0.005) && bd.total > 0;
  const breakdown = `<div class="m-panelbox m-breakdown" id="compound-breakdown"><h3>Where the final balance comes from${unit}</h3>
      ${barOk ? `<div class="m-bar" role="img" aria-label="${parts.map(([n, a]) => `${n} ${money(a)}`).join(', ')}">${parts.map(([n, a, i]) => `<span class="m-bar-${i}" style="flex-grow:${Math.max(a, 0)}"></span>`).join('')}</div>` : ''}
      <ul class="m-legend">${parts.map(([n, a, i]) => `<li><span class="m-swatch m-bar-${i}" aria-hidden="true"></span>${n}: <strong>${money(a)}</strong>${barOk ? ` (${Math.round((a / bd.total) * 100)}%)` : ''}</li>`).join('')}</ul></div>`;
  const share = r.futureValue > 0 ? Math.round((r.interest / r.futureValue) * 100) : 0;
  const c = compareStartingLater(v, waitChoice);
  const waitText = c ? monthsText(c.waitMonths) : '';
  const picker = c
    ? `<div class="cc-wait no-print" role="group" aria-label="Years to wait before starting">${WAIT_CHOICES.map((n) => `<button type="button" class="ghost" data-wait="${n}" aria-pressed="${waitChoice === n}">${n} year${n === 1 ? '' : 's'}</button>`).join('')}</div>`
    : '';
  const compare = withdrawsOn(v)
    ? ''
    : c
      ? `
    <div class="m-panelbox m-compare" id="compound-wait"><h3>Waiting ${waitText} costs you ${money(c.gap)}${unit}</h3>
      ${picker}
      ${c.scaled ? `<p class="m-strip">Your term is no longer than ${c.requestedYears} year${c.requestedYears === 1 ? '' : 's'}, so the wait is shortened to ${waitText}.</p>` : ''}
      <p>Same ${contributionPhrase(v, money)}${v.monthly > 0 && v.stepUp > 0 ? `, rising ${v.stepUp}% a year (the later plan restarts that schedule at ${money(v.monthly)} in its first year),` : ''} and ${v.rate}% return, same end date: starting now versus starting ${waitText} later (${monthsText(termMonths(v) - c.waitMonths)} of saving${contributionMonths(v) < termMonths(v) ? `; contributions run for ${monthsText(contributionMonths(v))} from the start, or the whole ${monthsText(termMonths(v) - c.waitMonths)} if that is shorter` : ''}).</p>
      ${v.start > 0 ? `<p class="m-strip">The ${money(v.start)} starting balance is assumed to sit idle (earning 0%) during the ${waitText} wait and is invested only when the later plan starts. If that money would be invested anyway, the real cost of waiting is smaller than shown.</p>` : ''}
      ${compareChartHtml(c, money)}
      <div class="m-table-wrap"><table class="m-table m-stack"><thead><tr><th scope="col"></th><th scope="col">Start now</th><th scope="col">Start ${waitText} later</th><th scope="col">Difference</th></tr></thead>
        <tbody><tr><th scope="row">Total contributed</th><td>${money(c.now.contributed)}</td><td>${money(c.later.contributed)}</td><td>${money(c.extraContributed)}</td></tr>
        <tr><th scope="row">End balance</th><td>${money(c.now.futureValue)}</td><td>${money(c.later.futureValue)}</td><td>${money(c.gap)}</td></tr></tbody></table></div>
      <p>Starting ${waitText} earlier means ${c.extraContributed > 0 ? `contributing ${money(c.extraContributed)} more` : 'contributing the same amount'} and ending with ${money(c.gap)} more.</p></div>`
      : `
    <p class="m-strip">Set a term of at least two months to compare starting now with starting later.</p>`;
  out.innerHTML = `
    ${printInputs(v)}
    <div class="m-tiles">
      <div class="m-tile" id="compound-double"><h3>Time to double</h3><p class="m-big">${doubleTile.value}</p><p>${doubleTile.caption}</p></div>
      <div class="m-tile"><h3>Total contributed</h3><p class="m-big">${money(r.contributed)}</p><p>${money(v.start)} to start plus ${contributionPhrase(v, money)}${v.monthly > 0 && v.stepUp > 0 ? `, rising ${v.stepUp}% a year` : ''}${v.annual > 0 && v.annualStepUp > 0 ? `, the lump sum rising ${v.annualStepUp}% a year` : ''}${contributes(v) && contributionMonths(v) < termMonths(v) ? `${v.stepUp > 0 || v.annualStepUp > 0 ? ',' : ''} for ${monthsText(contributionMonths(v))}` : ''}</p></div>
      <div class="m-tile"><h3>${today ? 'Growth after inflation' : 'Total interest earned'}</h3><p class="m-big m-better">${money(r.interest)}</p><p>${today ? "Balance in today's dollars minus what you put in" : taking ? 'All interest earned, including what was withdrawn' : `${share}% of the final balance`}</p></div>
    </div>
    ${retireCta(v, nominal)}
    ${breakdown}
    <div class="m-table-wrap"><table class="m-table m-stack"><caption>What your choices are worth (change one at a time)</caption>
      <thead><tr><th scope="col">Choice</th><th scope="col">You chose</th><th scope="col">Instead</th><th scope="col">Future value${unit}</th><th scope="col">Difference</th></tr></thead>
      <tbody>${effectRow('Compounding', frequencyLabel(v.frequency), frequencyLabel(fx.frequency.alt), fx.frequency)}${effectRow('Contribution timing', v.timing === 'end' ? 'End of period' : 'Beginning of period', fx.timing.alt === 'end' ? 'End of period' : 'Beginning of period', fx.timing)}${feeRow}</tbody></table></div>
    ${feeNote}
    ${goal}
    ${sim ? simNote : rangeNote}
    <div class="m-panelbox">${compoundChartHtml(r.years, money, sim ? { low: sim.low.years, high: sim.high.years, label: '10th to 90th percentile' } : range && { low: range.low.years, high: range.high.years, lowRate: range.lowRate, highRate: range.highRate }, v.basis, v.target > 0 ? v.target : null, yearlyCrossover(r.years, contributionMonths(v)), doubling, ageOf(v), spinNow?.paths ?? null)}</div>
    ${spinNow ? spinSummaryHtml(spinSummary(spinNow.paths, v.target > 0 ? v.target : null), money, monthsText(termMonths(v)), v.target > 0 ? v.target : null, unit) : ''}
    <div class="m-table-wrap"><table class="m-table m-stack" id="compound-levers"><caption>What moves the needle: change one thing at a time${unit}. The changes cost different amounts, so compare each gain with the extra you put in.</caption>
      <thead><tr><th scope="col">Change</th><th scope="col">Balance after ${monthsText(termMonths(v))}</th><th scope="col">Difference</th><th scope="col">Extra you put in</th></tr></thead>
      <tbody><tr><th scope="row">Your inputs</th><td>${money(levers.base)}</td><td>&mdash;</td><td>&mdash;</td></tr>${leverRows}</tbody></table></div>
    ${compare}
    <div id="compound-schedule"></div>
    ${faqCard(v, r)}`;
  schedule = { r, today, unit, cross, caption: yearsCaption(v), taking, age: ageOf(v) };
  drawSchedule();
  for (const t of out.querySelectorAll('.m-stack')) {
    const heads = [...t.querySelectorAll('thead th')].map((h) => h.textContent);
    for (const tr of t.querySelectorAll('tbody tr'))
      [...tr.querySelectorAll('td')].forEach((td, i) =>
        td.setAttribute('data-label', heads[i + 1] ?? ''),
      );
  }
  explainerBody.innerHTML = compoundingExplainer(v, r)
    .map((p) => {
      const marked = p.id === 'rule-of-72' && doubling.points.length;
      const more = marked
        ? ' The chart marks when your balance actually reaches 2\u00d7, 4\u00d7 and 8\u00d7 what you started with. Contributions count, so those years can differ from the rule. <a href="#compound-chart" class="cc-see-doublings">See the doublings on the chart</a>.'
        : '';
      return `<h3>${p.title}</h3><p>${p.text}${more}</p>`;
    })
    .join('');
  for (const a of explainerBody.querySelectorAll('.cc-see-doublings'))
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const wrap = out.querySelector('#compound-chart');
      wrap?.scrollIntoView({
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        block: 'center',
      });
      wrap?.focus({ preventScroll: true });
    });
  explainer.hidden = false;
  wireChart(out.querySelector('.cc-wrap'), r.years, ageOf(v));
  wirePlay(out.querySelector('.cc-figure'), r.years, ageOf(v));
  if (spinNow && spinAnimate && !reducedMotion())
    out.querySelector('.cc-wrap').classList.add('cc-spin-anim');
  spinAnimate = false;
  out.querySelector('.cc-spin-btn')?.addEventListener('click', () => {
    const paths = spinPaths(v);
    if (!paths) {
      say('Set a Volatility above 0 under Return & risk, then spin the market.');
      return;
    }
    spin = { key: JSON.stringify(v), paths };
    spinAnimate = true;
    render();
    say(`Spun ${paths.length} possible market histories.`);
    out.querySelector('.cc-spin-btn')?.focus();
  });
  for (const b of out.querySelectorAll('.cc-wait button')) {
    b.addEventListener('click', () => {
      waitChoice = Number(b.dataset.wait);
      render();
      out.querySelector(`.cc-wait [data-wait="${waitChoice}"]`)?.focus();
    });
  }
  for (const b of out.querySelectorAll('.cc-basis button')) {
    b.addEventListener('click', () => {
      if (inputs.basis.value === b.dataset.basis) return;
      inputs.basis.value = b.dataset.basis;
      render();
      persist();
      out.querySelector(`.cc-basis [data-basis="${b.dataset.basis}"]`)?.focus();
    });
  }
}

// Hover, tap and arrow keys show one year's balance, contributions and interest in a tooltip.
function wireChart(wrap, years, age = null) {
  const points = JSON.parse(wrap.dataset.points);
  const stop = stopYear(years);
  const line = wrap.querySelector('.cc-hover-line');
  const dot = wrap.querySelector('.cc-hover-dot');
  const tip = wrap.querySelector('.cc-tip');
  const svg = wrap.querySelector('svg');
  const [, , vw, vh] = svg.getAttribute('viewBox').split(' ').map(Number);
  let index = -1;
  const show = (i) => {
    index = Math.max(0, Math.min(points.length - 1, i));
    const p = points[index];
    const t = compoundTip(years[index], money, stop, age);
    line.setAttribute('x1', p.x * vw);
    line.setAttribute('x2', p.x * vw);
    dot.setAttribute('cx', p.x * vw);
    dot.setAttribute('cy', p.y * vh);
    line.classList.remove('cc-off');
    dot.classList.remove('cc-off');
    tip.innerHTML = `<strong>${t.title}</strong>${t.lines.map(([k, v]) => `<span>${k}: ${v}</span>`).join('')}`;
    tip.hidden = false;
    tip.classList.toggle('flip', p.x > 0.55);
    tip.style.left = `${p.x * 100}%`;
  };
  const hide = () => {
    index = -1;
    line.classList.add('cc-off');
    dot.classList.add('cc-off');
    tip.hidden = true;
  };
  const nearest = (clientX) => {
    const box = svg.getBoundingClientRect();
    const x = (clientX - box.left) / box.width;
    let best = 0;
    points.forEach((p, i) => {
      if (Math.abs(p.x - x) < Math.abs(points[best].x - x)) best = i;
    });
    return best;
  };
  wrap.addEventListener('pointermove', (e) => show(nearest(e.clientX)));
  wrap.addEventListener('pointerdown', (e) => show(nearest(e.clientX)));
  wrap.addEventListener('pointerleave', hide);
  wrap.addEventListener('blur', hide);
  wrap.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (step !== undefined) {
      e.preventDefault();
      show(index < 0 ? (step > 0 ? 0 : points.length - 1) : index + step);
    } else if (e.key === 'Escape') hide();
  });
}

// The last spin of the market: its paths and the inputs they were drawn for. Changing any input drops it.
let spin = null;
let spinAnimate = false;
let waitChoice = WAIT_CHOICES[WAIT_CHOICES.length - 1];
let stopPlay = () => {};
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const liveRegions = [hero, out];

// Play grows the chart from Today to the last year, counts the headline up with it and pops each
// milestone as its year passes. Pause holds the current year. The live regions go quiet while it
// runs and the status line announces only start, pause and finish. Reduced motion gets the
// finished chart with the markers, no Play.
function wirePlay(figure, years, age = null) {
  stopPlay();
  const playBtn = figure.querySelector('.cc-play-btn');
  const skipBtn = figure.querySelector('.cc-skip-btn');
  if (reducedMotion()) {
    figure.querySelector('.cc-play').hidden = true;
    return;
  }
  const wrap = figure.querySelector('.cc-wrap');
  const rect = figure.querySelector('.cc-reveal');
  const raceRect = out.querySelector('.cc-cmp-reveal');
  const [, , cw] = (out.querySelector('.cc-cmp-chart')?.getAttribute('viewBox') ?? '0 0 0 0')
    .split(' ')
    .map(Number);
  const pop = figure.querySelector('.cc-pop');
  const readout = figure.querySelector('.cc-readout');
  // In "What do I need?" the hero figure is the contribution answer, so Play counts up a detached figure instead.
  const needing = Boolean(hero.querySelector('.m-hero-goal'));
  const figureEl = needing
    ? document.createElement('span')
    : hero.querySelector('.m-hero-figure span');
  const finalText = needing ? money(years[years.length - 1].balance) : figureEl.textContent;
  const [, , vw] = figure.querySelector('svg').getAttribute('viewBox').split(' ').map(Number);
  const plot = compoundPlot(years);
  const marks = milestones(years);
  const dots = [...figure.querySelectorAll('.cc-ms')];
  const items = [...figure.querySelectorAll('.cc-ms-list li')];
  const last = plot.last;
  let raf = 0;
  let popTimer = 0;
  let pos = 0;
  let shown = -1;
  let began = 0;
  const quiet = (on) => {
    for (const r of liveRegions) r.setAttribute('aria-live', on ? 'off' : 'polite');
  };
  const at = (p) => {
    rect.setAttribute('width', (plot.left + (p / last) * (plot.right - plot.left)) * vw);
    figureEl.textContent = money(balanceAt(years, p));
    raceRect?.setAttribute('width', (plot.left + (p / last) * (plot.right - plot.left)) * cw);
    readout.textContent = `Year ${yearLabel(Math.floor(p))} of ${yearLabel(last)}${age === null ? '' : ` \u00b7 age ${ageLabel(age, Math.floor(p))}`} \u00b7 ${money(balanceAt(years, p))}`;
    for (const d of dots) d.classList.toggle('on', Number(d.dataset.year) <= p);
    for (const li of items) li.classList.toggle('on', Number(li.dataset.year) <= p);
  };
  const hold = () => {
    cancelAnimationFrame(raf);
    clearTimeout(popTimer);
    raf = 0;
    pop.hidden = true;
  };
  const finish = (text) => {
    hold();
    wrap.classList.remove('cc-anim');
    rect.setAttribute('width', vw);
    raceRect?.setAttribute('width', cw);
    figureEl.textContent = finalText;
    readout.textContent = '';
    for (const d of dots) d.classList.add('on');
    for (const li of items) li.classList.add('on');
    skipBtn.disabled = true;
    playBtn.textContent = 'Replay';
    pos = 0;
    quiet(false);
    if (text) say(text);
  };
  const frame = (now) => {
    pos = Math.min(last, ((now - began) / PLAY_MS) * last);
    at(pos);
    const hit = marks.filter((m) => m.year <= pos && m.year > shown);
    if (hit.length) {
      shown = pos;
      pop.textContent = hit.map((m) => `Year ${yearLabel(m.year)}: ${m.text}`).join('. ');
      pop.hidden = false;
      clearTimeout(popTimer);
      popTimer = setTimeout(() => (pop.hidden = true), 2500);
    }
    if (pos < last) raf = requestAnimationFrame(frame);
    else finish(`Finished. Future value ${finalText}.`);
  };
  const run = (from) => {
    wrap.classList.add('cc-anim');
    skipBtn.disabled = false;
    playBtn.textContent = 'Pause';
    quiet(true);
    began = performance.now() - (from / last) * PLAY_MS;
    at(from);
    raf = requestAnimationFrame(frame);
  };
  stopPlay = () => {
    hold();
    quiet(false);
  };
  playBtn.addEventListener('click', () => {
    if (raf) {
      hold();
      playBtn.textContent = 'Play';
      quiet(false);
      say(`Paused at ${readout.textContent}.`);
    } else if (wrap.classList.contains('cc-anim')) {
      quiet(true);
      run(pos);
    } else {
      shown = -1;
      pos = 0;
      say('Playing.');
      run(0);
    }
  });
  skipBtn.addEventListener('click', () => finish(`Skipped to the end. Future value ${finalText}.`));
}

const say = (text) => {
  message.textContent = text;
};

// Keeps the URL fragment and localStorage in step with the form; a link beats stored inputs.
function persist() {
  const v = values();
  if (invalidCompound(v).length) return;
  const text = encodeCompound(v);
  try {
    localStorage.setItem(COMPOUND_INPUTS_KEY, text);
  } catch {
    /* storage unavailable */
  }
  try {
    history.replaceState(null, '', text ? `#${text}` : location.pathname + location.search);
  } catch {
    /* not allowed here */
  }
}

form.addEventListener('input', () => {
  for (const f of COMPOUND_FIELDS) {
    const s = sliders[f.id];
    const n = parseNumber(inputs[f.id].value);
    if (s && Number.isFinite(n)) setSlider(f, n);
  }
  render();
  persist();
  say('');
});

let stored = '';
try {
  stored = localStorage.getItem(COMPOUND_INPUTS_KEY) ?? '';
} catch {
  /* storage unavailable */
}
writeValues(decodeCompound(location.hash.length > 1 ? location.hash : stored));
render();
advanced.open = !advancedBadge.hidden;

window.addEventListener('hashchange', () => {
  if (location.hash.length > 1) {
    writeValues(decodeCompound(location.hash));
    render();
  }
});

// Puts only the Fine-tune settings back to their defaults (Contribute for follows the term again).
resetFine.addEventListener('click', () => {
  const v = values();
  for (const f of COMPOUND_FIELDS) if (f.advanced) v[f.id] = f.default;
  v.contributeYears = v.years;
  v.contributeMonths = v.months;
  writeValues(v);
  render();
  persist();
  say('Fine-tune settings reset to defaults.');
});
const resetAll = () => {
  writeValues(compoundDefaults());
  cleared = JSON.stringify(values());
  render();
  persist();
  say('Reset to defaults.');
};
document.getElementById('compound-reset').addEventListener('click', resetAll);
document.getElementById('compound-presets-reset').addEventListener('click', resetAll);
document.getElementById('compound-copy').addEventListener('click', async () => {
  persist();
  try {
    await navigator.clipboard.writeText(location.href);
    say('Link copied.');
  } catch {
    say('Copy failed; copy the address from the browser bar instead.');
  }
});

// Share my plan: a card (image) and a link carrying the inputs. The starting balance stays out of
// both unless the box is ticked.
const sharePanel = document.getElementById('compound-share-panel');
const shareButton = document.getElementById('compound-share');
const shareStart = document.getElementById('compound-share-start');
const shareNative = document.getElementById('compound-share-native');
const includeStart = () => shareStart.checked;

function renderShare() {
  const v = values();
  if (sharePanel.hidden || invalidCompound(v).length) return;
  document.getElementById('compound-share-card').innerHTML = cardSvg(v, includeStart());
  document.getElementById('compound-share-note').textContent = includeStart()
    ? 'The card and link include your starting balance.'
    : 'Your starting balance is left out: the card and link calculate as if it were $0, so the number is lower than your own result.';
}

// The card as a PNG file, drawn through a canvas.
function cardPng() {
  const url = URL.createObjectURL(
    new Blob([cardSvg(values(), includeStart())], { type: 'image/svg+xml' }),
  );
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = CARD_W;
      canvas.height = CARD_H;
      canvas.getContext('2d').drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no image'))), 'image/png');
    };
    img.onerror = () => reject(new Error('no image'));
    img.src = url;
  });
}

shareButton.addEventListener('click', () => {
  sharePanel.hidden = !sharePanel.hidden;
  shareButton.setAttribute('aria-expanded', String(!sharePanel.hidden));
  renderShare();
});
shareStart.addEventListener('change', renderShare);
form.addEventListener('input', renderShare);
document.getElementById('compound-share-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(shareLink(values(), includeStart(), location.href));
    say('Link copied.');
  } catch {
    say('Copy failed; copy the address from the browser bar instead.');
  }
});
document.getElementById('compound-share-download').addEventListener('click', async () => {
  try {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await cardPng());
    a.download = 'my-compound-interest-plan.png';
    a.click();
    URL.revokeObjectURL(a.href);
  } catch {
    say('Could not make the image on this browser.');
  }
});
if (navigator.share) {
  shareNative.hidden = false;
  shareNative.addEventListener('click', async () => {
    const v = values();
    const data = {
      title: shareCard(v, includeStart()).title,
      url: shareLink(v, includeStart(), location.href),
    };
    try {
      const file = new File([await cardPng()], 'my-compound-interest-plan.png', {
        type: 'image/png',
      });
      if (navigator.canShare?.({ files: [file] })) data.files = [file];
    } catch {
      /* share the link alone */
    }
    try {
      await navigator.share(data);
    } catch {
      /* cancelled */
    }
  });
}
