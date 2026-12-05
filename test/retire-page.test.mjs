// The retirement page keeps keyboard focus and open hints across rebuilds, and keeps every row's hint current.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const loader = fileURLToPath(new URL('../scripts/load-page.mjs', import.meta.url));
const site = new URL('../site/', import.meta.url);

// Loads retire.html with an extra module that runs after the page script; its assertions throw on failure.
function check(body) {
  const dir = mkdtempSync(join(tmpdir(), 'fincalc-retire-'));
  try {
    const html = readFileSync(new URL('retire.html', site), 'utf8')
      .replace('src="menu.js"', `src="${new URL('menu.js', site).href}"`)
      .replace(
        '<script type="module" src="retire-app.js"></script>',
        `<script type="module" src="${new URL('retire-app.js', site).href}"></script><script type="module" src="check.mjs"></script>`,
      );
    writeFileSync(join(dir, 'page.html'), html);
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
