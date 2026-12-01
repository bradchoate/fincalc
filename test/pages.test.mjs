// Loads every calculator page and runs its scripts, so a page that crashes fails the suite.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const loader = fileURLToPath(new URL('../scripts/load-page.mjs', import.meta.url));
const site = fileURLToPath(new URL('../site/', import.meta.url));

// A process per page: scripts run once per module registry and share globals.
const load = (page) =>
  spawnSync(process.execPath, [loader, page], { encoding: 'utf8', timeout: 30_000 });

const pages = readdirSync(site).filter((name) => name.endsWith('.html'));

test('there are calculator pages to load', () => {
  assert.ok(pages.includes('index.html'));
});

for (const name of pages) {
  test(`${name} loads without a script error`, () => {
    const run = load(join(site, name));
    assert.equal(run.status, 0, run.stderr);
  });
}

function loadFixture(script) {
  const dir = mkdtempSync(join(tmpdir(), 'fincalc-page-'));
  try {
    writeFileSync(join(dir, 'page.html'), '<script type="module" src="app.js"></script>');
    if (script !== null) writeFileSync(join(dir, 'app.js'), `${script}\nexport {};\n`);
    return load(join(dir, 'page.html'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('a page whose script runs cleanly passes', () => {
  const run = loadFixture('document.body.append("ready");');
  assert.equal(run.status, 0, run.stderr);
});

const broken = {
  'throws while loading': 'document.getElementById("missing").append("x");',
  'throws later from a timer': 'setTimeout(() => { throw new Error("boom"); });',
  'leaves a rejected promise': 'Promise.reject(new Error("boom"));',
  'throws in an event listener':
    'addEventListener("ping", () => { throw new Error("boom"); }); dispatchEvent(new Event("ping"));',
  'logs an error': 'console.error("boom");',
  'is missing': null,
};

for (const [what, script] of Object.entries(broken)) {
  test(`a page whose script ${what} fails`, () => {
    const run = loadFixture(script);
    assert.equal(run.status, 1, run.stderr);
    assert.match(run.stderr, /page\.html/);
  });
}
