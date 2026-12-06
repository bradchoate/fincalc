// The retirement page keeps keyboard focus and open hints across rebuilds, and keeps every row's hint current.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const loader = fileURLToPath(new URL('../scripts/load-page.mjs', import.meta.url));
const site = new URL('../site/', import.meta.url);

// Loads retire.html with an extra module that runs after the page script; its assertions throw on
// failure. `before` runs ahead of the page script, to set up what a visit starts with.
function check(body, before = '') {
  const dir = mkdtempSync(join(tmpdir(), 'fincalc-retire-'));
  try {
    const html = readFileSync(new URL('retire.html', site), 'utf8')
      .replace('src="menu.js"', `src="${new URL('menu.js', site).href}"`)
      .replace(
        '<script type="module" src="retire-app.js"></script>',
        `<script type="module" src="before.mjs"></script><script type="module" src="${new URL('retire-app.js', site).href}"></script><script type="module" src="check.mjs"></script>`,
      );
    writeFileSync(join(dir, 'page.html'), html);
    cpSync(new URL('data/', site), join(dir, 'data'), { recursive: true });
    writeFileSync(join(dir, 'before.mjs'), `${before}\nexport {};\n`);
    writeFileSync(join(dir, 'check.mjs'), `${body}\nexport {};\n`);
    return spawnSync(process.execPath, [loader, join(dir, 'page.html')], {
      encoding: 'utf8',
      timeout: 30_000,
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const HELPERS = `
  import assert from 'node:assert/strict';
  const $$ = (s) => [...document.querySelectorAll(s)];
  const byText = (s, t) => $$(s).find((e) => e.textContent.trim() === t);
  const press = (e) => { e.focus(); e.click(); };
`;

test('pressing a chip, a checkbox or Delete leaves focus on a control, not the page', () => {
  const run = check(`${HELPERS}
    for (const t of ['Aggressive', 'Male', 'Healthier', 'Nominal dollars']) {
      const b = byText('button', t);
      press(b);
      assert.equal(document.activeElement.textContent.trim(), t, t);
    }
    byText('button', '+ Add income').click();
    byText('button', '+ Add expense').click();
    press(byText('.retire-row button', 'Healthcare'));
    assert.equal(document.activeElement.textContent.trim(), 'Healthcare');
    const life = document.getElementById('retire-row0-life');
    life.focus(); life.click();
    assert.equal(document.activeElement.id, 'retire-row0-life');
    press($$('.retire-row')[0].querySelector(':scope > button'));
    assert.equal($$('.retire-row').length, 1);
    assert.match(document.activeElement.getAttribute('aria-label'), /^Delete /);
    press($$('.retire-row')[0].querySelector(':scope > button'));
    assert.equal(document.activeElement.id, 'retire-add-income');
  `);
  assert.equal(run.status, 0, run.stderr);
});

test('an open (i) hint stays open when the form is rebuilt', () => {
  const run = check(`${HELPERS}
    const info = document.querySelector('[aria-label="About the mix"]');
    info.click();
    assert.equal(info.getAttribute('aria-expanded'), 'true');
    press(byText('button', 'Aggressive'));
    const again = document.querySelector('[aria-label="About the mix"]');
    assert.equal(again.getAttribute('aria-expanded'), 'true');
    assert.equal(document.getElementById('retire-mix-hint').hidden, false);
  `);
  assert.equal(run.status, 0, run.stderr);
});

test('every field has an (i) explainer, including the fields of a row', () => {
  const run = check(`${HELPERS}
    byText('button', '+ Add income').click();
    const row = $$('.retire-row')[0];
    for (const e of [...document.querySelectorAll('#retire-inputs input:not([type=range]), #retire-inputs .retire-field .retire-chips')]) {
      const field = e.closest('.retire-field, .retire-cell');
      assert.ok(field?.querySelector('.retire-info'), e.id || e.getAttribute('aria-label'));
    }
    assert.equal(row.querySelectorAll('.retire-info').length, 6);
    for (const r of $$('.retire-slider')) assert.ok(r.textContent.trim().length > 0);
  `);
  assert.equal(run.status, 0, run.stderr);
});

test("a row's hint updates when another field makes it pointless", () => {
  const run = check(`${HELPERS}
    byText('button', '+ Add income').click();
    const note = $$('.retire-row .retire-problem')[0];
    assert.equal(note.textContent, '');
    const end = document.getElementById('retire-endAge');
    end.value = '60';
    end.dispatchEvent(new Event('input', { bubbles: true }));
    assert.match(note.textContent, /no effect/);
    end.value = '100';
    end.dispatchEvent(new Event('input', { bubbles: true }));
    assert.equal(note.textContent, '');
  `);
  assert.equal(run.status, 0, run.stderr);
});

test('the plan-to-age problem shows next to the field', () => {
  const run = check(`${HELPERS}
    const end = document.getElementById('retire-endAge');
    end.value = '50';
    end.dispatchEvent(new Event('input', { bubbles: true }));
    assert.match(document.getElementById('retire-endAge-problem').textContent, /after your retirement age/);
  `);
  assert.equal(run.status, 0, run.stderr);
});

const SUMMARY = `${HELPERS}
  const wait = () => new Promise((done) => setTimeout(done, 450));
  const $ = (id) => document.getElementById(id);
  const type = (id, value) => {
    $(id).value = String(value);
    $(id).dispatchEvent(new Event('input', { bubbles: true }));
  };
  const card = (key) => document.querySelector('[data-card="' + key + '"]').textContent;
  const odds = () => document.querySelector('[data-card="risk"] .retire-card-value').textContent;
  await wait();
`;

test('the headline and the four cards follow the inputs', () => {
  const run = check(`${SUMMARY}
    assert.equal($$('.retire-card').length, 4);
    assert.match(card('rate'), /3\\.5%/);
    assert.match(card('median'), /Median money left at age 8\\d/);
    assert.match(card('worst'), /Retiring in \\d{4} or \\d{4}/);
    type('retire-spending', 40000);
    await wait();
    const before = odds();
    assert.ok($('retire-result').textContent.includes(before));
    assert.match(card('rate'), /4\\.7%/);
    assert.match(card('rate'), /spending, plus the tax taken on it, as a share of savings/);
    type('retire-spending', 20000);
    await wait();
    assert.match($('retire-result').textContent, /You’re in great shape/);
    assert.equal($('retire-result').dataset.level, 'good');
    assert.notEqual(odds(), before);
    assert.match(card('rate'), /2\\.4%/);
    type('retire-spending', 90000);
    await wait();
    assert.match($('retire-result').textContent, /High risk/);
  `);
  assert.equal(run.status, 0, run.stderr);
});

test('suggestions show only for a risky plan, and tapping one applies it', () => {
  const run = check(`${SUMMARY}
    const nudges = () => $$('#retire-nudges button');
    assert.equal($('retire-nudges').hidden, true);
    type('retire-spending', 40000);
    await wait();
    assert.equal($('retire-nudges').hidden, false);
    assert.equal(nudges().length, 3);
    const quoted = nudges()[0].textContent.match(/drops to (<?\\d+%)/)[1];
    const spending = Number($('retire-spending').value);
    press(nudges()[0]);
    assert.ok(Number($('retire-spending').value) < spending);
    assert.equal(document.activeElement.id, 'retire-result');
    await wait();
    assert.equal(odds(), quoted);
    type('retire-spending', 20000);
    await wait();
    assert.equal($('retire-nudges').hidden, true);
    assert.equal(nudges().length, 0);
  `);
  assert.equal(run.status, 0, run.stderr);
});

test('a suggestion worked out for the old inputs cannot be tapped', () => {
  const run = check(`${SUMMARY}
    type('retire-spending', 40000);
    await wait();
    type('retire-spending', 60000);
    assert.ok($$('#retire-nudges button').length > 0);
    assert.ok($$('#retire-nudges button').every((b) => b.disabled));
    await wait();
    assert.ok($$('#retire-nudges button').every((b) => !b.disabled));
  `);
  assert.equal(run.status, 0, run.stderr);
});

test('a plan with no result shows no cards or suggestions', () => {
  const run = check(`${SUMMARY}
    type('retire-endAge', 50);
    await wait();
    assert.equal($('retire-cards').hidden, true);
    assert.equal($('retire-nudges').hidden, true);
    type('retire-endAge', 100);
    await wait();
    assert.equal($('retire-cards').hidden, false);
  `);
  assert.equal(run.status, 0, run.stderr);
});

test('the withdrawal rate slider sets spending, and follows spending and savings', () => {
  const run = check(`${SUMMARY}
    const rate = () => $('retire-rate').value;
    const slider = $('retire-rate').closest('.retire-field').querySelector('input[type=range]');
    assert.equal(rate(), '3.53');
    type('retire-taxRate', 0);
    assert.equal(rate(), '3');
    assert.equal(slider.value, '3');
    slider.value = '5';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    assert.equal(rate(), '5');
    assert.equal($('retire-spending').value, '50000');
    await wait();
    assert.match(card('rate'), /5\\.0%/);
    type('retire-rate', 3.25);
    assert.equal(rate(), '3.25');
    assert.equal($('retire-spending').value, '32500');
    type('retire-spending', 60000);
    assert.equal(rate(), '6');
    assert.equal(slider.value, '6');
    type('retire-balance', 2000000);
    assert.equal(rate(), '3');
    assert.equal($('retire-spending').value, '60000');
    type('retire-balance', 0);
    assert.equal(rate(), '');
    assert.ok($('retire-rate').disabled && slider.disabled);
    type('retire-balance', 100000);
    assert.equal(rate(), '60');
    assert.ok(!$('retire-rate').disabled && !slider.disabled);
    $('retire-reset').click();
    assert.equal($('retire-rate').value, '3.53');
  `);
  assert.equal(run.status, 0, run.stderr);
});

test('the page explains how it works and carries the disclaimer', () => {
  const run = check(`${HELPERS}
    const how = document.getElementById('retire-how');
    assert.equal(how.tagName, 'DETAILS');
    for (const words of [/historical cycles/i, /Monte Carlo/, /mortality/i, /today.s dollars/i])
      assert.match(how.textContent, words);
    assert.match(document.querySelector('.disclaimer').textContent, /not financial advice/i);
  `);
  assert.equal(run.status, 0, run.stderr);
});

test('the page cites its data sources and credits the calculator that inspired it', () => {
  const run = check(`${HELPERS}
    const text = (e) => e.textContent.replace(/\\s+/g, ' ');
    const how = text(document.getElementById('retire-how'));
    for (const words of [/Shiller/, /Social Security/, /Society of Actuaries/, /Engaging Data/])
      assert.match(how, words);
    const footer = document.querySelector('.retire-sources');
    for (const words of [/Shiller/, /Social Security Administration/, /Society of Actuaries/])
      assert.match(text(footer), words);
    const links = [...document.querySelectorAll('a')].map((a) => a.href);
    for (const url of [
      'https://shillerdata.com/',
      'https://www.ssa.gov/oact/STATS/table4c6.html',
      'https://mort.soa.org/',
      'https://engaging-data.com/will-money-last-retire-early/',
    ])
      assert.ok(links.includes(url), url);
  `);
  assert.equal(run.status, 0, run.stderr);
});

test('the page declares its icon, so no missing favicon is logged to the console', () => {
  const html = readFileSync(new URL('retire.html', site), 'utf8');
  assert.match(html, /<link rel="icon" href="favicon\.svg" type="image\/svg\+xml" \/>/);
});

test('a returning visitor gets their stored plan back, not a blank page', () => {
  const run = check(
    `${HELPERS}
    assert.equal(document.getElementById('retire-spending').value, '55000');
    assert.match(document.getElementById('retire-result').textContent, /\\$55,000/);
  `,
    `localStorage.setItem('fincalc.retire.inputs', JSON.stringify({ spending: 55000 }));`,
  );
  assert.equal(run.status, 0, run.stderr);
});

test('the empty result holds a screen of room, so the form does not jump when data arrives', () => {
  const html = readFileSync(new URL('retire.html', site), 'utf8');
  const css = readFileSync(new URL('retire.css', site), 'utf8');
  // :empty only matches with nothing at all between the tags.
  assert.match(html, /<section id="retire-result"[^>]*><\/section>/);
  assert.match(css, /\.retire-result:empty \{\s*min-height: 100vh;/);
});

test('the sources line stays off the printed summary', () => {
  const css = readFileSync(new URL('retire.css', site), 'utf8');
  const print = css.slice(css.indexOf('@media print'));
  assert.match(print, /\.retire-sources,[\s\S]*?display: none !important/);
});
