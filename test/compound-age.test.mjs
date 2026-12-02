import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ageLabel,
  compoundDefaults,
  decodeCompound,
  encodeCompound,
  hasAge,
  headline,
  invalidCompound,
  simulateCompound,
} from '../site/compound.js';
import { compoundChartHtml, compoundTip } from '../site/compound-chart.js';

const plan = (over = {}) => ({ ...compoundDefaults(), ...over });
const money = (n) => `$${Math.round(n)}`;

test('Age is optional: the default has none, is valid, and the headline is unchanged', () => {
  const v = compoundDefaults();
  assert.equal(v.age, null);
  assert.equal(hasAge(v), false);
  assert.deepEqual(invalidCompound(v), []);
  assert.match(headline(v, simulateCompound(v)), /^After 30 years, /);
  assert.equal(encodeCompound(v), '');
});

test('Age must be a whole number from 0 to 100 when given', () => {
  assert.deepEqual(invalidCompound(plan({ age: 45 })), []);
  assert.deepEqual(invalidCompound(plan({ age: 0 })), []);
  for (const age of [-1, 101, 45.5, NaN])
    assert.deepEqual(invalidCompound(plan({ age })), ['Your age (optional)']);
});

test('The headline is phrased by age', () => {
  const v = plan({ age: 35 });
  assert.match(headline(v, simulateCompound(v)), /^By age 65, your /);
  const w = plan({ age: 35, years: 1, months: 6 });
  assert.match(headline(w, simulateCompound(w)), /^By age 36 and 6 mo, /);
});

test('ageLabel adds whole years and shows leftover months', () => {
  assert.equal(ageLabel(45, 10), '55');
  assert.equal(ageLabel(45, 1.5), '46 and 6 mo');
  assert.equal(ageLabel(45, 0), '45');
});

test('Age goes in the share link and comes back out of it', () => {
  const v = plan({ age: 42 });
  assert.match(encodeCompound(v), /(^|&)age=42(&|$)/);
  assert.equal(decodeCompound(encodeCompound(v)).age, 42);
  assert.equal(decodeCompound('age=abc').age, null);
  assert.equal(decodeCompound('age=45.5').age, null);
  assert.equal(decodeCompound('age=150').age, null);
  assert.equal(decodeCompound('#years=10').age, null);
});

test('The chart axis and tooltip use ages when set, and years otherwise', () => {
  const v = plan({ age: 45, years: 20 });
  const years = simulateCompound(v).years;
  const html = compoundChartHtml(years, money, null, null, null, null, null, 45);
  assert.match(html, />Age 45</);
  assert.match(html, />65</);
  assert.doesNotMatch(html, />Today</);
  assert.match(html, /axis is your age, starting at 45/);
  const plain = compoundChartHtml(years, money);
  assert.match(plain, />Today</);
  assert.doesNotMatch(plain, /Age 45/);
  assert.equal(compoundTip(years[9], money, null, 45).title, 'Year 10 · age 55');
  assert.equal(compoundTip(years[9], money).title, 'Year 10');
});

test('The page has Until age kept in sync with Years, and the table gains an Age column', () => {
  const js = readFileSync(new URL('../site/compound-app.js', import.meta.url), 'utf8');
  assert.match(js, /text\.textContent = 'Until age'/);
  assert.match(js, /inputs\.years\.value = n - a/);
  assert.match(js, /\['Age'\]/);
});
