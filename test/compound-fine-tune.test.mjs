// The compound page's default view is five inputs plus a Fine-tune drawer that counts what differs from default.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const loader = fileURLToPath(new URL('../scripts/load-page.mjs', import.meta.url));
const site = new URL('../site/', import.meta.url);

// Loads compound.html with an extra module that runs after the page script; its assertions throw on failure.
function check(body, hash = '') {
  const dir = mkdtempSync(join(tmpdir(), 'fincalc-fine-'));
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
    return spawnSync(process.execPath, [loader, join(dir, 'page.html')], {
      encoding: 'utf8',
      timeout: 30_000,
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('the default view shows five inputs, Years and Months in one row, and a closed empty Fine-tune', () => {
  const run = check(`
    import assert from 'node:assert/strict';
    const form = document.getElementById('compound-inputs');
    const drawer = form.querySelector('details.m-advanced');
    assert.ok(drawer.querySelector('summary').textContent.includes('Fine-tune'));
    assert.equal(drawer.open, false);
    assert.equal(drawer.querySelector('#compound-advanced-badge').hidden, true);
    const outside = [...form.querySelectorAll('input[type=text], select')].filter((e) => !drawer.contains(e) && e.name !== 'untilAge' && e.name !== 'mode');
    assert.deepEqual(outside.map((e) => e.name), ['start', 'monthly', 'contribFrequency', 'years', 'months', 'age', 'rate']);
    const years = document.getElementById('field-years');
    assert.equal(years.parentElement, document.getElementById('field-months').parentElement);
    assert.deepEqual([...drawer.querySelectorAll('.m-fine-title')].map((h) => h.firstChild.textContent.trim()),
      ['Contributions', 'Withdrawals', 'Return & risk', 'Tax & fees']);
  `);
  assert.equal(run.status, 0, run.stderr);
});

test('a changed fine-tune setting opens the drawer, counts per group, and Reset these leaves the five inputs alone', () => {
  const run = check(
    `
    import assert from 'node:assert/strict';
    const form = document.getElementById('compound-inputs');
    const drawer = form.querySelector('details.m-advanced');
    assert.equal(drawer.open, true);
    const badge = drawer.querySelector('#compound-advanced-badge');
    assert.equal(badge.hidden, false);
    assert.equal(badge.textContent, '2 changed');
    assert.ok(drawer.querySelector('summary').getAttribute('aria-label').includes('2 changed'));
    assert.ok(document.getElementById('field-taxRate').closest('.field').classList.contains('m-changed'));
    const reset = drawer.querySelector('.m-fine-reset');
    assert.equal(reset.hidden, false);
    const start = document.getElementById('field-start').value;
    assert.match(start, /25,000/);
    reset.click();
    assert.equal(badge.hidden, true);
    assert.equal(document.getElementById('field-taxRate').value, '0');
    assert.equal(document.getElementById('field-start').value, start);
    assert.equal(document.getElementById('field-years').value, '30');
  `,
    'taxRate=20&fee=1&start=25000',
  );
  assert.equal(run.status, 0, run.stderr);
});

test('Reset clears every example chip, even the one that matches the defaults, until something changes', () => {
  const run = check(`
    import assert from 'node:assert/strict';
    const chips = () => [...document.querySelectorAll('#compound-presets button, #compound-habits button')];
    const pressed = () => chips().filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.preset);
    assert.deepEqual(pressed(), ['retirement']);
    document.getElementById('compound-reset').click();
    assert.deepEqual(pressed(), []);
    chips().find((b) => b.dataset.preset === 'retirement').click();
    assert.deepEqual(pressed(), ['retirement']);
    chips().find((b) => b.dataset.preset === 'hundred').click();
    assert.deepEqual(pressed(), ['hundred']);
    document.getElementById('compound-reset').click();
    assert.deepEqual(pressed(), []);
  `);
  assert.equal(run.status, 0, run.stderr);
});

test('the Reset button beside the example chips unselects the chip and restores every input', () => {
  const run = check(`
    import assert from 'node:assert/strict';
    const chips = () => [...document.querySelectorAll('#compound-presets button, #compound-habits button')];
    const pressed = () => chips().filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.preset);
    const form = document.getElementById('compound-inputs');
    const snapshot = () => [...form.querySelectorAll('input, select')].map((e) => e.value).join('|');
    const before = snapshot();
    chips().find((b) => b.dataset.preset === 'hundred').click();
    assert.deepEqual(pressed(), ['hundred']);
    assert.notEqual(snapshot(), before);
    document.getElementById('compound-presets-reset').click();
    assert.deepEqual(pressed(), []);
    assert.equal(snapshot(), before);
  `);
  assert.equal(run.status, 0, run.stderr);
});
