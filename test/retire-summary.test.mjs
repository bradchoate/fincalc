// The headline, card figures and "what would fix it?" suggestions of the retirement calculator.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { combine } from '../site/mortality.js';
import { simulate } from '../site/retire.js';
import { defaults, toEngine } from '../site/retire-inputs.js';
import {
  THRESHOLDS,
  ageBand,
  headline,
  level,
  riskText,
  suggest,
  summarize,
} from '../site/retire-summary.js';

const read = (name) =>
  JSON.parse(readFileSync(new URL(`../site/data/${name}.json`, import.meta.url), 'utf8'));
const market = read('shiller');
const mortality = read('mortality');

// A plan that runs out in some histories; the defaults are deliberately calmer.
const plan = (over = {}) => ({ ...defaults(), spending: 40000, ...over });
const run = (state) => {
  const result = simulate(toEngine(state), market, { perCycle: true });
  return { result, combined: combine(result, mortality, state) };
};
const risk = (state) => run(state).combined.lifetimeRuin;
const summary = (state) => {
  const { result, combined } = run(state);
  return summarize(state, result, combined, mortality);
};

test('the default thresholds are under 5, 5 to 15, and over 15 percent', () => {
  assert.deepEqual(THRESHOLDS, { caution: 5, high: 15 });
  assert.equal(level(0), 'good');
  assert.equal(level(0.044), 'good');
  assert.equal(level(0.05), 'caution');
  assert.equal(level(0.15), 'caution');
  assert.equal(level(0.16), 'high');
});

test('the level agrees with the whole percentage that is shown', () => {
  assert.equal(riskText(0.0496), '5%');
  assert.equal(level(0.0496), 'caution');
  assert.equal(riskText(0.152), '15%');
  assert.equal(level(0.152), 'caution');
});

test('thresholds can be changed', () => {
  assert.equal(level(0.08, { caution: 10, high: 30 }), 'good');
  assert.equal(level(0.2, { caution: 10, high: 30 }), 'caution');
});

test('a risk that rounds to nothing does not read as none', () => {
  assert.equal(riskText(0), '0%');
  assert.equal(riskText(0.002), '<1%');
});

test('ages are described by decade', () => {
  assert.equal(ageBand(81), 'early 80s');
  assert.equal(ageBand(85), 'mid 80s');
  assert.equal(ageBand(88), 'late 80s');
});

test('the headline follows the level', () => {
  const good = headline({ risk: 0.03, brokeAge: 90 });
  assert.equal(good.icon, '✅');
  assert.equal(good.title, 'You’re in great shape.');
  assert.match(good.text, /3% chance you’d run out of money while still alive/);
  assert.doesNotMatch(good.text, /typically/);

  const close = headline({ risk: 0.12, brokeAge: 88 });
  assert.equal(close.icon, '⚠️');
  assert.equal(close.title, 'Cutting it close.');
  assert.match(close.text, /12% chance.*typically in your late 80s/);

  const high = headline({ risk: 0.42, brokeAge: 79 });
  assert.equal(high.icon, '🛑');
  assert.equal(high.title, 'High risk.');
  assert.match(high.text, /42% chance.*late 70s.*spending less or retiring later/);

  assert.match(headline({ risk: 0, brokeAge: null }).text, /no historical market/i);
});

test('the summary figures come from the same run as the chart', () => {
  const s = summary(plan());
  assert.equal(s.risk, risk(plan()));
  assert.ok(s.brokeAge > 55 && s.brokeAge < 100);
  assert.ok(s.lifeAge > 80 && s.lifeAge < 90);
  assert.ok(s.medianLeft >= 0);
});

test('median money left counts the histories that ran out as nothing', () => {
  const s = summary(plan({ spending: 200000 }));
  assert.equal(s.medianLeft, 0);
});

test('life expectancy past the end of the plan is held at the end of the plan', () => {
  assert.equal(summary(plan({ endAge: 70 })).lifeAge, 70);
});

test('the worst starting years are the toughest ones, from different eras', () => {
  const { worst } = summary(plan());
  assert.equal(worst.length, 2);
  assert.ok(Math.abs(worst[0].startYear - worst[1].startYear) >= 10);
  const { result } = run(plan());
  const earliest = Math.min(...result.perCycle.map((c) => c.failedAge ?? Infinity));
  assert.equal(worst[0].failedAge, earliest);
});

test('suggestions appear only above a 5% risk', () => {
  const safe = plan({ spending: 20000 });
  assert.ok(risk(safe) < 0.05);
  assert.deepEqual(suggest(safe, market, mortality), []);
});

test('every suggestion really lowers the risk it quotes', () => {
  for (const over of [{}, { spending: 70000 }, { retireAge: 65 }, { flexCut: 10 }]) {
    const state = plan(over);
    const before = Math.round(risk(state) * 100);
    const list = suggest(state, market, mortality);
    assert.ok(list.length >= 2, JSON.stringify(over));
    for (const s of list) {
      const after = risk({ ...state, ...s.patch });
      assert.equal(s.risk, after, s.label);
      assert.ok(Math.round(after * 100) < before, s.label);
      assert.ok(s.label.includes(riskText(after)), s.label);
    }
  }
});

test('the three suggestions are spending, retirement age and flexibility', () => {
  const list = suggest(plan(), market, mortality);
  assert.deepEqual(
    list.map((s) => Object.keys(s.patch)[0]),
    ['spending', 'retireAge', 'flexCut'],
  );
  assert.match(list[0].label, /^Spend \$\d+k\/yr less → risk drops to /);
  assert.match(list[1].label, /^Retire \d+ years? later → risk drops to /);
  assert.match(list[2].label, /^Allow a \d+% spending cut in bad years → risk drops to /);
});

test('the smallest change that reaches safety is the one offered', () => {
  const state = plan({ retireAge: 65 });
  const [spend] = suggest(state, market, mortality);
  assert.equal(level(spend.risk), 'good');
  const less = { ...state, spending: spend.patch.spending + 1000 };
  assert.notEqual(level(risk(less)), 'good');
});

test('a change that cannot help is not offered', () => {
  // Already at the oldest retirement age, and already cutting as much as is suggested.
  const state = plan({ retireAge: 80, flexCut: 20, spending: 90000 });
  const keys = suggest(state, market, mortality).map((s) => Object.keys(s.patch)[0]);
  assert.deepEqual(keys, ['spending']);
});

test('with nothing to spend less of, there is no spending suggestion', () => {
  const state = plan({
    spending: 0,
    extras: [
      {
        type: 'expense',
        label: 'Custom',
        amount: 60000,
        fromAge: 55,
        toAge: null,
        inflation: true,
      },
    ],
  });
  assert.ok(!suggest(state, market, mortality).some((s) => 'spending' in s.patch));
});

test('the untouched default plan does not open on high risk', () => {
  assert.notEqual(level(risk(defaults())), 'high');
});
