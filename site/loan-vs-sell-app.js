// Page script for the stock-backed loan vs. selling shares calculator: inputs form and results.
import { attachHover } from './chart-hover.js';
import { groupWhileTyping } from './grouping.js';
import {
  LOAN_FIELDS,
  groupAmount,
  invalidFields,
  loanDefaults,
  loanProblem,
  parseAmount,
} from './loan-vs-sell.js';
import { loanResults, loanResultsHtml } from './loan-vs-sell-results.js';

const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

const form = document.getElementById('loan-inputs');
const message = document.getElementById('loan-message');
const output = document.getElementById('loan-results');
const inputs = {};
const errors = {};

for (const f of LOAN_FIELDS) {
  const label = document.createElement('label');
  label.className = 'field';
  label.dataset.field = f.id;
  const text = document.createElement('span');
  text.textContent = f.label;
  let input;
  if (f.type === 'select') {
    input = document.createElement('select');
    for (const o of f.options) input.add(new Option(o.label, o.value));
  } else {
    input = document.createElement('input');
    input.type = f.money ? 'text' : 'number';
    if (!f.money) {
      input.min = f.min;
      input.max = f.max ?? '';
      input.step = f.integer ? '1' : 'any';
    }
    input.inputMode = 'decimal';
  }
  input.name = f.id;
  input.id = `field-${f.id}`;
  label.append(text, input);
  const error = document.createElement('span');
  error.className = 'field-error';
  error.id = `error-${f.id}`;
  error.hidden = true;
  input.setAttribute('aria-describedby', error.id);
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
    label.append(tip);
  }
  label.append(error);
  if (f.money) {
    groupWhileTyping(input);
    input.addEventListener('focus', () => {
      const n = parseAmount(input.value);
      if (Number.isFinite(n)) input.value = groupAmount(String(n));
    });
    input.addEventListener('blur', () => {
      const n = parseAmount(input.value);
      if (Number.isFinite(n)) input.value = usd.format(n);
    });
  }
  input.addEventListener('input', check);
  if (f.type === 'select') input.addEventListener('change', check);
  inputs[f.id] = input;
  errors[f.id] = error;
  form.append(label);
}

function read() {
  const v = {};
  for (const f of LOAN_FIELDS) {
    const raw = inputs[f.id].value;
    v[f.id] =
      f.type === 'select' ? raw : f.money ? parseAmount(raw) : raw === '' ? NaN : Number(raw);
  }
  return v;
}

function check() {
  const v = read();
  const bad = invalidFields(v);
  for (const f of LOAN_FIELDS) {
    errors[f.id].hidden = !bad[f.id];
    errors[f.id].textContent = bad[f.id] ?? '';
    inputs[f.id].setAttribute('aria-invalid', String(Boolean(bad[f.id])));
  }
  message.textContent = loanProblem(v) ?? '';
  show(v);
}

// Redraws the results, keeping the table open if the visitor opened it.
function show(v) {
  const open = output.querySelector('.loan-table')?.open ?? false;
  const results = loanResults(v);
  output.innerHTML = loanResultsHtml(results);
  if (!results.section) return;
  output.querySelector('.loan-table').open = open;
  attachHover(output.querySelector('.chart-wrap'), results.section);
}

function fill(values) {
  for (const f of LOAN_FIELDS) {
    inputs[f.id].value = f.money ? usd.format(values[f.id]) : values[f.id];
  }
  check();
}

form.addEventListener('submit', (e) => e.preventDefault());
document.getElementById('loan-reset').addEventListener('click', () => fill(loanDefaults()));
fill(loanDefaults());
