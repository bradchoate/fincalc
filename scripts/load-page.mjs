// Loads one HTML page in jsdom and runs its module scripts:
// node scripts/load-page.mjs <page.html> [?query or #fragment]
// Exits 1 on a script error. One page per process, because the scripts run against Node's globals.
import { readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspect } from 'node:util';
import { JSDOM, VirtualConsole } from 'jsdom';

// Long enough for the work a page defers with a short timer once its scripts have run.
const SETTLE_MS = 100;

const path = resolve(process.argv[2]);
const pageUrl = pathToFileURL(path);
let failed = false;

function fail(error) {
  failed = true;
  process.stderr.write(`${basename(path)}: ${inspect(error)}\n`);
}

process.on('uncaughtException', fail);
process.on('unhandledRejection', fail);
console.error = (...args) => fail(args.join(' '));

// jsdom reports what an event listener throws here instead of throwing it.
const virtualConsole = new VirtualConsole();
virtualConsole.on('jsdomError', (error) => {
  // "Not implemented" is a gap in jsdom, not a fault in the page.
  if (error.type !== 'not-implemented') fail(error.cause ?? error);
});

const { window } = new JSDOM(readFileSync(path, 'utf8'), {
  url: `https://fincalc.test/${basename(path)}${process.argv[3] ?? ''}`,
  pretendToBeVisual: true,
  virtualConsole,
});

// What every browser has and jsdom lacks.
window.matchMedia = (media) => ({
  media,
  matches: false,
  addEventListener() {},
  removeEventListener() {},
});
window.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
window.CSS = { escape: (value) => String(value).replace(/[^\w-]/g, '\\$&') };
// The pages fetch only their own data files, so serve those from beside the page.
window.fetch = async (url) => {
  try {
    return new Response(readFileSync(new URL(url, pageUrl)));
  } catch {
    return new Response(null, { status: 404 });
  }
};

// Put the page's globals where a module script looks for them. Node has its own versions of
// some (events must be jsdom's to be dispatched on its nodes), so those are replaced.
const replaced = ['Event', 'CustomEvent', 'EventTarget', 'navigator', 'localStorage', 'fetch'];
const events = ['addEventListener', 'removeEventListener', 'dispatchEvent'];
for (const key of new Set([...Object.getOwnPropertyNames(window), ...replaced, ...events])) {
  if (key in globalThis && !replaced.includes(key)) continue;
  const value = events.includes(key) ? window[key].bind(window) : window[key];
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
}

const scripts = [...window.document.querySelectorAll('script')];
if (!scripts.length) fail('the page has no scripts');
for (const script of scripts) {
  const src = script.getAttribute('src');
  if (script.type !== 'module' || !src) {
    fail(`only <script type="module" src> can be checked, not ${script.outerHTML}`);
    continue;
  }
  try {
    await import(new URL(src, pageUrl).href);
  } catch (error) {
    fail(error);
  }
}

await new Promise((done) => setTimeout(done, SETTLE_MS));
process.exit(failed ? 1 : 0);
