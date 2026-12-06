// The share link, downloads and cross-links on the retirement and compound calculator pages.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const loader = fileURLToPath(new URL('../scripts/load-page.mjs', import.meta.url));
const site = new URL('../site/', import.meta.url);

const HELPERS = `
  import assert from 'node:assert/strict';
  const $ = (id) => document.getElementById(id);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const byText = (s, t) => $$(s).find((e) => e.textContent.trim() === t);
  const wait = (ms = 600) => new Promise((done) => setTimeout(done, ms));
  const type = (id, value) => {
    $(id).value = String(value);
    $(id).dispatchEvent(new Event('input', { bubbles: true }));
  };
  let copied = null;
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (t) => { copied = t; } },
  });
  const saved = [];
  let blob = null;
  URL.createObjectURL = (b) => { blob = b; return 'blob:x'; };
  URL.revokeObjectURL = () => {};
  HTMLAnchorElement.prototype.click = function () { saved.push([this.download, blob]); };
  await wait();
`;

// Loads a page at `address` (a query or fragment), then runs `body` in it.
function check(page, address, body) {
  const dir = mkdtempSync(join(tmpdir(), 'fincalc-share-'));
  try {
    // Module scripts run in document order, so the check goes last, after the page's own.
    const html = readFileSync(new URL(page, site), 'utf8')
      .replace(/src="([\w-]+\.js)"/g, (_, name) => `src="${new URL(name, site).href}"`)
      .replace('</body>', '<script type="module" src="check.mjs"></script></body>');
    writeFileSync(join(dir, 'page.html'), html);
    cpSync(new URL('data/', site), join(dir, 'data'), { recursive: true });
    writeFileSync(join(dir, 'check.mjs'), `${HELPERS}\n${body}\nexport {};\n`);
    const run = spawnSync(process.execPath, [loader, join(dir, 'page.html'), address], {
      encoding: 'utf8',
      timeout: 60_000,
    });
    assert.equal(run.status, 0, run.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const SNAPSHOT = `
  const snapshot = () => ({
    headline: $('retire-result').textContent,
    cards: $('retire-cards').textContent,
    inputs: $$('#retire-inputs input').map((i) => i.type === 'checkbox' ? i.checked : i.value),
    pressed: $$('[aria-pressed="true"]').map((b) => b.textContent),
    tab: $$('[role="tab"][aria-selected="true"]').map((b) => b.textContent),
    table: $$('.retire-table')[0].textContent,
  });
`;

test('opening the shared link reproduces the result and the view', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fincalc-snap-'));
  const file = join(dir, 'snap.json');
  try {
    check(
      'retire.html',
      '',
      `${SNAPSHOT}
      const { writeFileSync } = await import('node:fs');
      type('retire-spending', 52000);
      type('retire-retireAge', 62);
      byText('button', 'Male').click();
      byText('button', 'Nominal dollars').click();
      byText('button', '+ Add income').click();
      byText('.retire-row button', 'Pension').click();
      byText('button', 'Every history').click();
      document.querySelector('.retire-chart details').open = true;
      await wait();
      // The address bar follows along without pressing anything.
      assert.match(location.search, /spending=52000/);
      byText('button', 'Share my plan').click();
      await wait();
      assert.equal(copied, location.href);
      assert.equal($('retire-share-status').textContent, 'Link copied.');
      assert.ok($$('.retire-table tr').length > 10);
      writeFileSync(${JSON.stringify(file)}, JSON.stringify({ search: location.search, snap: snapshot() }));
    `,
    );
    const { search, snap } = JSON.parse(readFileSync(file, 'utf8'));
    check(
      'retire.html',
      search,
      `${SNAPSHOT}
      assert.deepEqual(snapshot(), ${JSON.stringify(snap)});
      assert.equal(location.search, ${JSON.stringify(search)});
      // Looking at someone's link does not overwrite the plan saved here.
      assert.equal(localStorage.getItem('fincalc.retire.inputs'), null);
    `,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('on a phone, Share my plan opens the share sheet with the chance in the title', () => {
  check(
    'retire.html',
    '',
    `
    let shared = null;
    Object.defineProperty(navigator, 'share', { configurable: true, value: async (d) => { shared = d; } });
    globalThis.matchMedia = (media) => ({ media, matches: media === '(pointer: coarse)' });
    byText('button', 'Share my plan').click();
    await wait();
    assert.match(shared.title, /^Will my money last\\? I have a [<>]?\\d+% chance\\.$/);
    assert.equal(shared.url, location.href);
    assert.equal(copied, null);
  `,
  );
});

test('both CSV downloads hold the plan on screen', () => {
  check(
    'retire.html',
    '?v=1&retireAge=60&endAge=90',
    `
    byText('button', 'Download CSV: every year').click();
    byText('button', 'Download CSV: odds by age').click();
    assert.deepEqual(saved.map((s) => s[0]), ['retirement-every-year.csv', 'retirement-odds-by-age.csv']);
    const [years, odds] = await Promise.all(saved.map((s) => s[1].text()));
    assert.match(years, /^Start year,/);
    assert.equal((years.match(/\\r\\n1871,/g) ?? []).length, 30);
    assert.match(odds, /^Age reached,/);
    assert.equal(odds.trim().split('\\r\\n').length, 32);
  `,
  );
});

test('a plan with no result offers nothing to share or download', () => {
  check(
    'retire.html',
    '',
    `
    assert.equal($('retire-share').hidden, false);
    type('retire-endAge', 50);
    await wait();
    assert.equal($('retire-share').hidden, true);
  `,
  );
});

test('the retirement page links to the compound calculator with the savings as the target', () => {
  check(
    'retire.html',
    '',
    `
    const link = $('retire-goal-link');
    assert.equal(link.textContent, 'How do I get to $1,000,000? → Compound interest calculator');
    assert.match(link.getAttribute('href'), /^compound\\.html#.*target=1000000/);
    type('retire-balance', 800000);
    await wait();
    assert.match(link.textContent, /\\$800,000/);
    assert.match(link.getAttribute('href'), /target=800000/);
  `,
  );
});

test('the compound results link to the retirement page with the projected balance', () => {
  check(
    'compound.html',
    '#age=35&years=25',
    `
    const { decodeCompound, simulateCompound, inTodaysDollars } = await import(${JSON.stringify(new URL('compound.js', site).href)});
    const v = decodeCompound('age=35&years=25');
    const today = Math.round(inTodaysDollars(simulateCompound(v), v.inflation).futureValue);
    const link = $('compound-retire-link');
    assert.equal(link.textContent, 'Planning to retire? See if your money will last →');
    assert.equal(link.getAttribute('href'), 'retire.html?balance=' + today + '&retireAge=60');
    assert.ok(link.closest('p').textContent.includes('$' + today.toLocaleString('en-US')));
  `,
  );
});

test('a prefill link fills the retirement page', () => {
  check(
    'retire.html',
    '?balance=612346&retireAge=60',
    `
    assert.equal($('retire-balance').value, '612346');
    assert.equal($('retire-retireAge').value, '60');
  `,
  );
});
