import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  HABIT_PRESETS,
  compoundDefaults,
  decodeCompound,
  encodeCompound,
  habitHook,
  invalidCompound,
  roundedMoney,
  simulateCompound,
} from '../site/compound.js';

const apply = (p) => ({ ...compoundDefaults(), ...p.values });

test('the three habit presets exist with the right amount and frequency', () => {
  const by = Object.fromEntries(HABIT_PRESETS.map((p) => [p.id, p.values]));
  assert.equal(by.coffee.monthly * 52, 1820); // $5 a day, saved weekly
  assert.equal(by.coffee.contribFrequency, 'weekly');
  assert.deepEqual([by.streaming.monthly, by.streaming.contribFrequency], [15, 'monthly']);
  assert.deepEqual([by.hundred.monthly, by.hundred.contribFrequency], [100, 'monthly']);
});

test('each habit preset is valid and survives the link round-trip', () => {
  for (const p of HABIT_PRESETS) {
    const v = apply(p);
    assert.deepEqual(invalidCompound(v), [], p.id);
    assert.deepEqual(decodeCompound(encodeCompound(v)), v, p.id);
  }
});

test('the hook quotes the same future value the calculator computes', () => {
  for (const p of HABIT_PRESETS) {
    const r = simulateCompound(apply(p));
    const hook = habitHook(p, r.futureValue, false);
    assert.ok(hook.startsWith(`${p.habit} for 30 years becomes about `), hook);
    assert.ok(hook.includes(roundedMoney(r.futureValue)), hook);
    assert.ok(hook.endsWith(' at 7%.'), hook);
  }
  assert.match(habitHook(HABIT_PRESETS[0], 1e5, true), /\(today's dollars\)\.$/);
});

test('existing examples are kept and the page has a habit chip group', () => {
  const html = readFileSync(new URL('../site/compound.html', import.meta.url), 'utf8');
  assert.match(html, /id="compound-habits"/);
  assert.match(html, /id="compound-habit-hook"/);
  assert.match(html, /id="compound-presets"/);
});
