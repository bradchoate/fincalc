// Goal mode ("What do I need?"): the solved contribution reaches the target, and the mode travels in the link.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  COMPOUND_FIELDS,
  compoundDefaults,
  decodeCompound,
  encodeCompound,
  goalHero,
  goalMode,
  inTodaysDollars,
  simulateCompound,
  solveGoal,
} from '../site/compound.js';

const money = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
const balance = (v) => {
  const r = simulateCompound(v);
  return (v.basis === 'today' ? inTodaysDollars(r, v.inflation) : r).futureValue;
};

test('mode is a choice field defaulting to "What will I have?"', () => {
  const f = COMPOUND_FIELDS.find((x) => x.id === 'mode');
  assert.deepEqual(
    f.options.map((o) => o.value),
    ['have', 'need'],
  );
  assert.equal(compoundDefaults().mode, 'have');
  assert.equal(goalMode(compoundDefaults()), false);
});

test('plugging the solved contribution back in hits the target within a cent of rounding', () => {
  const cases = [
    {},
    { contribFrequency: 'weekly' },
    { contribFrequency: 'annually', annual: 0 },
    { accountType: 'interest', taxRate: 24 },
    { fee: 0.5 },
    { basis: 'today', inflation: 3 },
    { accountType: 'stocks', taxRate: 15, fee: 0.25, basis: 'today', inflation: 2.5, stepUp: 3 },
  ];
  for (const c of cases) {
    const v = { ...compoundDefaults(), mode: 'need', target: 750000, ...c };
    const g = solveGoal(v);
    assert.equal(g.monthly.status, 'ok', JSON.stringify(c));
    const hit = balance({ ...v, monthly: g.monthly.value });
    assert.ok(hit >= v.target, `${JSON.stringify(c)} reaches the target (${hit})`);
    const under = balance({ ...v, monthly: g.monthly.value - 0.02 });
    assert.ok(under < v.target, `${JSON.stringify(c)} is tight (${under})`);
  }
});

test('the goal headline gives the contribution and the shortfall of the current plan', () => {
  const v = { ...compoundDefaults(), mode: 'need', target: 2000000 };
  const g = solveGoal(v);
  const h = goalHero(v, g, money);
  assert.match(h.label, /To reach \$2,000,000 after 30 years, contribute/);
  assert.equal(h.figure, `${money(Math.ceil(g.monthly.value))} a month`);
  assert.match(h.sub, /ends at .* short/);
});

test('the goal headline says so when the plan already reaches it, and when none can', () => {
  const easy = { ...compoundDefaults(), mode: 'need', target: 1000 };
  assert.equal(goalHero(easy, solveGoal(easy), money).figure, 'Nothing more');
  const none = { ...compoundDefaults(), mode: 'need', target: 1e12, years: 1 };
  assert.equal(goalHero(none, solveGoal(none), money).figure, 'Not reachable');
  const unset = { ...compoundDefaults(), mode: 'need' };
  assert.equal(goalHero(unset, solveGoal(unset), money).figure, 'Enter a target');
});

test('the mode and the target are kept in the shareable link', () => {
  const v = { ...compoundDefaults(), mode: 'need', target: 900000 };
  const text = encodeCompound(v);
  assert.match(text, /mode=need/);
  assert.match(text, /target=900000/);
  const back = decodeCompound(text);
  assert.equal(back.mode, 'need');
  assert.equal(back.target, 900000);
  assert.equal(encodeCompound(compoundDefaults()).includes('mode'), false);
  assert.equal(decodeCompound('mode=bogus').mode, 'have');
});

const loader = fileURLToPath(new URL('../scripts/load-page.mjs', import.meta.url));
const site = new URL('../site/', import.meta.url);

// Loads compound.html with an extra module that runs after the page script; its assertions throw on failure.
function check(body, hash = '') {
  const dir = mkdtempSync(join(tmpdir(), 'fincalc-goal-'));
  try {
    const html = readFileSync(new URL('compound.html', site), 'utf8')
      .replace('src="menu.js"', `src="${new URL('menu.js', site).href}"`)
      .replace(
        '<script type="module" src="compound-app.js"></script>',
        `<script type="module" src="pre.mjs"></script><script type="module" src="${new URL('compound-app.js', site).href}"></script><script type="module" src="check.mjs"></script>`,
      );
    writeFileSync(join(dir, 'page.html'), html);
    writeFileSync(join(dir, 'pre.mjs'), `location.hash = '${hash}';\nexport {};\n`);
    writeFileSync(join(dir, 'check.mjs'), `${body}\nexport {};\n`);
    return spawnSync(process.execPath, [loader, join(dir, 'page.html')], { encoding: 'utf8' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('the page starts in "What will I have?" and the toggle switches to the goal answer', () => {
  const run = check(`
    import assert from 'node:assert/strict';
    const hero = () => document.getElementById('compound-hero');
    const btn = (m) => document.querySelector('.m-mode [data-mode="' + m + '"]');
    assert.equal(btn('have').getAttribute('aria-pressed'), 'true');
    assert.match(hero().textContent, /Future value after/);
    assert.equal(document.getElementById('compound-goal-gap'), null);
    btn('need').click();
    assert.equal(btn('need').getAttribute('aria-pressed'), 'true');
    assert.equal(document.getElementById('field-mode').value, 'need');
    assert.equal(document.getElementById('field-target').value, '$1,000,000');
    assert.match(hero().textContent, /To reach .1,000,000 after 30 years, contribute/);
    assert.match(hero().textContent, /a month/);
    assert.ok(document.getElementById('compound-goal-gap'));
    const target = document.getElementById('field-target').closest('.field');
    assert.equal(target.closest('details'), null, 'the target sits with the main inputs');
    assert.match(location.hash, /mode=need/);
    assert.match(location.hash, /target=1000000/);
    btn('have').click();
    assert.match(hero().textContent, /Future value after/);
    assert.ok(target.closest('details'), 'the target goes back to Fine-tune');
    assert.doesNotMatch(location.hash, /mode=/);
  `);
  assert.equal(run.status, 0, run.stderr);
});

test('a link with the mode and target opens in goal mode', () => {
  const run = check(
    `
    import assert from 'node:assert/strict';
    assert.equal(document.getElementById('field-mode').value, 'need');
    assert.match(document.getElementById('compound-hero').textContent, /To reach .500,000/);
    assert.equal(document.querySelector('.m-advanced').open, false);
  `,
    'mode=need&target=500000',
  );
  assert.equal(run.status, 0, run.stderr);
});
