// The retirement calculator's shareable address, and the links between it and the compound
// interest calculator. Pure (no DOM) so it runs under node; retire-app.js and compound-app.js
// own the page.
import { decodeCompound, encodeCompound } from './compound.js';
import { ADVANCED, CORE, restore } from './retire-inputs.js';

export const VIEW_DEFAULTS = { view: 'outcomes', hideDead: false, table: false };
const NUMBERS = [...CORE, ...ADVANCED].map((f) => f.id).concat('stocks', 'cash');
const FIELDS = [...NUMBERS, 'sex', 'health'];
// Marks an address that holds a whole plan, as opposed to one that only prefills a field or two.
const WHOLE = 'v';

// Every input is written, defaults too, so a link keeps meaning the same plan whatever the
// recipient has stored and even if a default changes later. A row's label goes last, so it may
// hold commas.
export function encodePlan(state, view) {
  const p = new URLSearchParams({ [WHOLE]: '1' });
  for (const id of FIELDS) p.set(id, String(state[id]));
  p.set('dollars', state.real ? 'real' : 'nominal');
  if (view.view !== VIEW_DEFAULTS.view) p.set('view', view.view);
  if (view.hideDead) p.set('hideDead', '1');
  if (view.table) p.set('table', '1');
  for (const r of state.extras)
    p.append(
      'row',
      [r.type, r.amount, r.fromAge, r.toAge ?? '', r.inflation ? 1 : 0, r.label].join(','),
    );
  return p.toString();
}

function decodeRow(text) {
  const parts = text.split(',');
  if (parts.length < 6) return null;
  const [type, amount, fromAge, toAge, inflation] = parts;
  return {
    type,
    amount,
    fromAge,
    toAge: toAge === '' ? null : toAge,
    inflation: inflation !== '0',
    label: parts.slice(5).join(','),
  };
}

// The plan and view for an address's query string. `stored` is the plan saved in this browser, or
// null. A whole plan in the address replaces it; a prefill changes only the fields it names.
export function readPlan(search, stored) {
  const p = new URLSearchParams(search);
  const whole = p.has(WHOLE);
  const raw = whole ? {} : { ...stored };
  for (const id of FIELDS) {
    const text = p.get(id);
    if (text === null || (NUMBERS.includes(id) && !Number.isFinite(Number(text)))) continue;
    raw[id] = text;
  }
  const view = { ...VIEW_DEFAULTS };
  if (whole) {
    raw.real = p.get('dollars') !== 'nominal';
    raw.extras = p.getAll('row').map(decodeRow).filter(Boolean);
    if (p.get('view') === 'histories') view.view = 'histories';
    view.hideDead = p.get('hideDead') === '1';
    view.table = p.get('table') === '1';
  }
  return { state: restore(raw), view };
}

// The retirement page with the savings (today's dollars) and, when known, the age filled in.
export function retirementLink({ balance, retireAge }) {
  if (!(balance >= 1)) return null;
  const p = new URLSearchParams({ balance: String(Math.round(balance)) });
  const field = CORE.find((f) => f.id === 'retireAge');
  if (retireAge >= field.min && retireAge <= field.max)
    p.set('retireAge', String(Math.round(retireAge)));
  return `retire.html?${p}`;
}

// The compound calculator working out how to reach `target`, which is in today's dollars like
// every retirement input. `stored` is that calculator's saved plan, which comes along.
export function compoundGoalLink(target, stored) {
  if (!(target > 0)) return null;
  const v = { ...decodeCompound(stored), mode: 'need', target, basis: 'today' };
  return `compound.html#${encodeCompound(v)}`;
}

// `risk` is the chance of running out of money while alive, 0 to 1.
export function shareTitle(risk) {
  let chance = `${100 - Math.round(risk * 100)}%`;
  if (chance === '100%' && risk > 1e-9) chance = '>99%';
  if (chance === '0%' && risk < 1 - 1e-9) chance = '<1%';
  return `Will my money last? I have a ${chance} chance.`;
}
