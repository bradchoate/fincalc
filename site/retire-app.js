// The retirement calculator page: the inputs panel, a first summary of the result and the chart.
import { combine } from './mortality.js';
import { simulate } from './retire.js';
import { createChart } from './retire-chart.js';
import { chartModel, money as short } from './retire-chart-data.js';
import {
  ADVANCED,
  CORE,
  HEALTH,
  LABELS,
  MAX_ROWS,
  MIXES,
  SEXES,
  activeMix,
  clampField,
  defaults,
  newRow,
  problems,
  rateTone,
  restore,
  rowProblem,
  setMix,
  toEngine,
  withdrawalRate,
} from './retire-inputs.js';

const KEY = 'fincalc.retire.inputs';
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
const money = (n) => `$${Math.round(n).toLocaleString('en-US')}`;

async function load(url) {
  try {
    const res = await fetch(url);
    if (res.ok) return await res.json();
  } catch {
    /* offline: inputs still work, the result says so */
  }
  return null;
}
const [data, mortality] = await Promise.all([
  load('data/shiller.json'),
  load('data/mortality.json'),
]);

const chart = createChart($('retire-chart'), {
  onDollars(real) {
    state.real = real;
    changed({ rebuild: true });
  },
});

let state = defaults();
try {
  state = restore(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
} catch {
  /* no stored plan */
}

let timer = 0;
function changed({ rebuild = false, focus } = {}) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage unavailable */
  }
  if (rebuild) build(focus);
  else refreshReadouts();
  // Throttle rather than debounce: a slider drag keeps updating the result.
  if (!timer)
    timer = setTimeout(() => {
      timer = 0;
      showResult();
    }, 50);
}

// An (i) button that shows or hides a hint on tap or Enter; the hint is a
// real paragraph, so screen readers can find it and nothing relies on hover.
function infoButton(label, hint) {
  const p = el('p', {
    className: 'retire-hint field-note',
    hidden: true,
    id: `${hint.id}-hint`,
    textContent: hint.text,
  });
  const b = el('button', {
    type: 'button',
    className: 'ghost retire-info',
    textContent: 'i',
  });
  b.setAttribute('aria-label', `About ${label}`);
  b.setAttribute('aria-expanded', 'false');
  b.setAttribute('aria-controls', p.id);
  b.addEventListener('click', () => {
    p.hidden = !p.hidden;
    b.setAttribute('aria-expanded', String(!p.hidden));
  });
  return { b, p };
}

const readouts = [];

// A number box plus a slider kept in step, for one field.
function numberField(f) {
  const id = `retire-${f.id}`;
  const wrap = el('div', { className: 'retire-field' });
  const unit = f.kind === 'money' ? '$' : f.kind === 'percent' ? '%' : 'years';
  const label = el('label', {
    htmlFor: id,
    textContent: `${f.label} (${unit === 'years' ? 'age' : unit})`,
  });
  const num = el('input', {
    type: 'number',
    id,
    inputMode: 'decimal',
    min: f.min,
    max: f.max,
    step: f.step,
    value: state[f.id],
  });
  const range = el('input', {
    type: 'range',
    min: f.min,
    max: f.max,
    step: f.step,
    value: state[f.id],
  });
  range.setAttribute('aria-label', f.label);
  const { b, p } = infoButton(f.label, { id, text: f.hint });
  const top = el('span', {}, label);
  const note = el('p', { className: 'retire-problem', id: `${id}-problem` });
  note.setAttribute('role', 'status');
  readouts.push(() => {
    note.textContent = problems(state).find((x) => x.field === f.id)?.message ?? '';
  });
  wrap.append(top, el('span', {}, num, b), range, note);
  const set = (value, from) => {
    // Typing may pass through values out of range; clamp only once it is committed.
    state[f.id] = clampField(f, value);
    if (from !== num) num.value = state[f.id];
    if (from !== range) range.value = state[f.id];
    changed();
  };
  range.addEventListener('input', () => set(range.value, range));
  num.addEventListener('input', () => {
    if (num.value !== '') set(num.value, num);
  });
  num.addEventListener('change', () => set(num.value));
  wrap.append(p);
  return wrap;
}

function chips(items, isOn, pick, groupLabel, key = groupLabel) {
  const g = el('div', { className: 'retire-chips', role: 'group' });
  g.setAttribute('aria-label', groupLabel);
  for (const item of items) {
    const b = el('button', { type: 'button', className: 'ghost', textContent: item.label });
    b.dataset.fk = `${key}:${item.label}`;
    b.setAttribute('aria-pressed', String(isOn(item)));
    b.addEventListener('click', () => pick(item));
    g.append(b);
  }
  return g;
}

function mixField() {
  const wrap = el('div', { className: 'retire-field' });
  const info = infoButton('the mix', { id: 'retire-mix', text: HINTS.mix });
  wrap.append(
    el('span', { className: 'retire-label', textContent: 'Stocks / bonds / cash mix' }),
    info.b,
  );
  const readout = el('span', { id: 'retire-mix-readout' });
  readout.setAttribute('aria-live', 'polite');
  wrap.append(readout);
  wrap.append(
    chips(
      MIXES,
      (m) => activeMix(state) === m.id,
      (m) => {
        state = { ...state, stocks: m.stocks, bonds: m.bonds, cash: m.cash };
        changed({ rebuild: true });
      },
      'Mix presets',
    ),
  );
  const stocks = el('input', { type: 'range', min: 0, max: 100, step: 5, value: state.stocks });
  const cash = el('input', { type: 'range', min: 0, max: 100, step: 5, value: state.cash });
  const sync = () => {
    state = setMix(state, { stocks: Number(stocks.value), cash: Number(cash.value) });
    cash.value = state.cash;
    changed();
    for (const b of wrap.querySelectorAll('.retire-chips button'))
      b.setAttribute(
        'aria-pressed',
        String(activeMix(state) === MIXES.find((m) => m.label === b.textContent)?.id),
      );
  };
  stocks.addEventListener('input', sync);
  cash.addEventListener('input', sync);
  wrap.append(
    el('label', { className: 'retire-slider' }, 'Stocks', stocks),
    el('label', { className: 'retire-slider' }, 'Cash', cash),
    info.p,
  );
  readouts.push(() => {
    readout.textContent = `${state.stocks}% stocks, ${state.bonds}% bonds, ${state.cash}% cash`;
    stocks.value = state.stocks;
    cash.value = state.cash;
  });
  return wrap;
}

function choiceField(label, key, options) {
  const wrap = el('div', { className: 'retire-field' });
  const info = infoButton(label, { id: `retire-${key}`, text: HINTS[key] });
  wrap.append(el('span', { className: 'retire-label', textContent: label }), info.b);
  wrap.append(
    chips(
      options,
      (o) => state[key] === o.value,
      (o) => {
        state[key] = o.value;
        changed({ rebuild: true });
      },
      label,
    ),
    info.p,
  );
  return wrap;
}

function rateReadout() {
  const p = el('p', { className: 'retire-rate', id: 'retire-rate' });
  readouts.push(() => {
    const rate = withdrawalRate(state);
    p.dataset.tone = rateTone(rate);
    p.textContent =
      rate === null
        ? 'Withdrawal rate: enter some savings'
        : `Withdrawal rate: ${rate.toFixed(1)}% of savings per year`;
  });
  return p;
}

const HINTS = {
  mix: 'How your savings are split between stocks, bonds and cash. More stocks have grown faster in the past but swing more.',
  sex: 'Used only for the life-expectancy odds in the chart. Women live longer on average.',
  health:
    'Picks which life-expectancy table to use: average, or shifted for better or poorer health.',
  real: "Today's dollars take inflation out, so amounts mean what they would buy now. Nominal dollars are the raw future amounts.",
  rowLabel: 'A name for this line, so you can tell it apart. It does not change the result.',
  rowAmount: 'The yearly amount, before any tax rate you set above.',
  rowFrom: 'The age this starts.',
  rowTo: 'The last age this applies. Tick "For life" to run it to the end of the plan.',
  rowLife: 'Keeps this going until the age you plan to.',
  rowGrow:
    'On means the amount rises with inflation each year, so it keeps its buying power. Off keeps the same dollar figure.',
};

function rowEditor(row, i) {
  const k = `row${i}`;
  const box = el('div', { className: 'retire-row', role: 'group' });
  box.setAttribute(
    'aria-label',
    `${row.type === 'income' ? 'Income' : 'Expense'} ${i + 1}: ${row.label}`,
  );
  const labelInput = el('input', { type: 'text', value: row.label, maxLength: 40 });
  labelInput.addEventListener('input', () => {
    row.label = labelInput.value;
    changed();
  });
  // A labelled input with its own (i) explainer.
  const cell = (key, text, input, hint, wide) => {
    const id = `retire-${k}-${key}`;
    input.id = id;
    const { b, p } = infoButton(text, { id, text: hint });
    const check = input.type === 'checkbox';
    const label = el('label', { htmlFor: id }, ...(check ? [input, ` ${text}`] : [text]));
    const head = el('span', { className: 'retire-cell-head' }, label, b);
    return el(
      'div',
      { className: `retire-cell${wide ? ' retire-row-wide' : ''}` },
      head,
      ...(check ? [] : [input]),
      p,
    );
  };
  box.append(
    chips(
      LABELS.map((label) => ({ label })),
      (c) => row.label === c.label,
      (c) => {
        row.label = c.label;
        changed({ rebuild: true });
      },
      'Label presets',
      `${k}:label`,
    ),
  );
  const num = (key, value, extra = {}) => {
    const n = el('input', { type: 'number', inputMode: 'numeric', min: 0, value, ...extra });
    n.addEventListener('input', () => {
      row[key] = n.value === '' ? (key === 'toAge' ? null : 0) : Number(n.value);
      changed();
    });
    return n;
  };
  const note = el('p', { className: 'retire-problem retire-row-wide' });
  note.setAttribute('role', 'status');
  // Every change can affect any row (the plan's end age, say), so all hints refresh together.
  readouts.push(() => {
    note.textContent = rowProblem(row, state);
  });
  const life = el('input', { type: 'checkbox', checked: row.toAge === null });
  life.dataset.fk = `${k}:life`;
  const to = num('toAge', row.toAge ?? '', { disabled: row.toAge === null });
  life.addEventListener('change', () => {
    row.toAge = life.checked ? null : Math.max(row.fromAge + 1, state.endAge);
    changed({ rebuild: true });
  });
  const grow = el('input', { type: 'checkbox', checked: row.inflation });
  grow.addEventListener('change', () => {
    row.inflation = grow.checked;
    changed();
  });
  const del = el('button', { type: 'button', className: 'ghost', textContent: 'Delete' });
  del.dataset.fk = `${k}:delete`;
  del.setAttribute('aria-label', `Delete ${row.label}`);
  del.addEventListener('click', () => {
    state.extras.splice(i, 1);
    // The deleted row's button is gone: land on its neighbour, or on Add.
    const next = Math.min(i, state.extras.length - 1);
    changed({ rebuild: true, focus: next >= 0 ? `row${next}:delete` : 'add-income' });
  });
  box.append(
    cell('label', 'Label', labelInput, HINTS.rowLabel, true),
    cell('amount', 'Annual amount ($)', num('amount', row.amount), HINTS.rowAmount),
    cell('from', 'Start age', num('fromAge', row.fromAge), HINTS.rowFrom),
    cell('to', 'End age', to, HINTS.rowTo),
    cell('life', 'For life', life, HINTS.rowLife),
    cell('grow', 'Grows with inflation', grow, HINTS.rowGrow, true),
    del,
    note,
  );
  return box;
}

// Rebuilds the form from `state`. A rebuild replaces the focused control, so the
// same control (by data-fk) takes focus again, and any open (i) hints stay open.
function build(focusKey = document.activeElement?.dataset?.fk) {
  const open = [...document.querySelectorAll('.retire-hint:not([hidden])')].map((p) => p.id);
  readouts.length = 0;
  const core = $('retire-core');
  core.replaceChildren(el('legend', { textContent: 'Your plan' }));
  core.append(
    numberField(CORE[0]),
    numberField(CORE[1]),
    rateReadout(),
    numberField(CORE[2]),
    mixField(),
  );
  core.append(choiceField('Sex', 'sex', SEXES));
  const adv = $('retire-advanced-body');
  adv.replaceChildren(
    numberField(ADVANCED[0]),
    choiceField('Life expectancy table', 'health', HEALTH),
    ...ADVANCED.slice(1).map(numberField),
    choiceField('Show results in', 'real', [
      { value: true, label: "Today's dollars" },
      { value: false, label: 'Nominal dollars' },
    ]),
  );
  $('retire-rows').replaceChildren(...state.extras.map(rowEditor));
  for (const id of ['retire-add-income', 'retire-add-expense'])
    $(id).disabled = state.extras.length >= MAX_ROWS;
  for (const id of open) {
    const p = $(id);
    if (!p) continue;
    p.hidden = false;
    document.querySelector(`[aria-controls="${id}"]`)?.setAttribute('aria-expanded', 'true');
  }
  refreshReadouts();
  if (focusKey)
    [...document.querySelectorAll('[data-fk]')].find((e) => e.dataset.fk === focusKey)?.focus();
}

function refreshReadouts() {
  for (const r of readouts) r();
}

function showResult() {
  const out = $('retire-result');
  const issues = problems(state).filter((p) => !p.field.startsWith('row'));
  const engine = toEngine(state);
  if (!engine) {
    chart.hide();
    out.replaceChildren(el('p', { textContent: issues[0]?.message ?? 'Check your inputs.' }));
    return;
  }
  if (!data) {
    chart.hide();
    out.replaceChildren(
      el('p', {
        textContent: 'The market history could not be loaded, so there is no result yet.',
      }),
    );
    return;
  }
  let r;
  try {
    r = simulate(engine, data, { perCycle: true });
  } catch (e) {
    chart.hide();
    out.replaceChildren(el('p', { textContent: e.message }));
    return;
  }
  out.replaceChildren(
    el('p', { className: 'retire-big', textContent: `${Math.round(r.successRate * 100)}%` }),
    el('p', {
      textContent: `Your money lasted to age ${state.endAge} in ${r.succeeded} of ${r.cycles} historical starting years, spending ${money(state.spending)} a year from ${money(state.balance)}.`,
    }),
  );
  showChart(engine, r);
}

function showChart(engine, r) {
  if (!mortality) {
    chart.hide();
    $('retire-result').append(
      el('p', { textContent: 'The life tables could not be loaded, so there is no chart.' }),
    );
    return;
  }
  const who = { sex: state.sex, health: state.health };
  const sex = SEXES.find((s) => s.value === state.sex).label;
  const health = HEALTH.find((h) => h.value === state.health).label.toLowerCase();
  chart.update(chartModel(r, combine(r, mortality, who), engine), {
    real: state.real,
    title: `Money lasted in ${Math.round(r.successRate * 100)}% of historical cycles`,
    details: [
      `Savings ${short(state.balance)}`,
      `spending ${short(state.spending)} a year`,
      `age ${state.retireAge} to ${state.endAge}`,
      `${state.stocks}/${state.bonds}/${state.cash} stocks/bonds/cash`,
      `tax ${state.taxRate}%`,
      `fees ${state.fee}%`,
      ...(state.flexCut > 0
        ? [`cuts ${state.flexCut}% below ${state.flexThreshold}% of savings`]
        : []),
      ...(engine.extras.length ? [`${engine.extras.length} income/expense items`] : []),
      `${sex.toLowerCase()}, ${health} life table`,
    ].join(' · '),
  });
}

$('retire-add-income').dataset.fk = 'add-income';
$('retire-add-expense').dataset.fk = 'add-expense';
$('retire-add-income').addEventListener('click', () => {
  state.extras.push(newRow('income'));
  changed({ rebuild: true });
});
$('retire-add-expense').addEventListener('click', () => {
  state.extras.push(newRow('expense'));
  changed({ rebuild: true });
});
$('retire-reset').addEventListener('click', () => {
  state = defaults();
  changed({ rebuild: true });
});

build();
showResult();
