// The plain-English answer, the card figures and the "what would fix it?"
// suggestions of the retirement calculator. Pure, no DOM.
//
// "Risk" throughout is combine().lifetimeRuin: the chance of running out of
// money while still alive.
import { combine, lifeExpectancy, survival } from './mortality.js';
import { simulate } from './retire.js';
import { rankCycles } from './retire-chart-data.js';
import { CORE, toEngine } from './retire-inputs.js';

// Whole percentages of risk. Under `caution` is in great shape, over `high` is
// high risk, anything between is cutting it close. Suggestions appear above
// `caution`.
export const THRESHOLDS = { caution: 5, high: 15 };

// The percentage as shown. Levels and comparisons use it too, so the words
// never disagree with the number beside them.
const whole = (risk) => Math.round(risk * 100);

export const riskText = (risk) => (risk > 1e-9 && whole(risk) === 0 ? '<1%' : `${whole(risk)}%`);

export function level(risk, thresholds = THRESHOLDS) {
  const pct = whole(risk);
  if (pct < thresholds.caution) return 'good';
  return pct > thresholds.high ? 'high' : 'caution';
}

export function ageBand(age) {
  const last = age % 10;
  return `${last < 4 ? 'early' : last < 7 ? 'mid' : 'late'} ${age - last}s`;
}

const HEADLINES = {
  good: { icon: '✅', title: 'You’re in great shape.' },
  caution: { icon: '⚠️', title: 'Cutting it close.' },
  high: { icon: '🛑', title: 'High risk.' },
};

export function headline({ risk, brokeAge }, thresholds = THRESHOLDS) {
  const tone = level(risk, thresholds);
  let text;
  if (!(risk > 1e-9))
    text = 'In this test, no historical market left you without money while you were still alive.';
  else {
    const when =
      tone === 'good' || brokeAge === null ? '' : `, typically in your ${ageBand(brokeAge)}`;
    text = `There’s a ${riskText(risk)} chance you’d run out of money while still alive${when}.`;
    if (tone === 'high') text += ' Try spending less or retiring later.';
  }
  return { level: tone, ...HEADLINES[tone], text };
}

// The age by which half the ruin (weighted by being alive then) has happened.
function typicalBrokeAge(result, alive) {
  const first = result.years[0].age;
  const broke = result.perCycle
    .filter((c) => c.failedAge !== null)
    .map((c) => ({ age: c.failedAge, weight: alive[c.failedAge - first] }))
    .sort((a, b) => a.age - b.age);
  const half = broke.reduce((sum, b) => sum + b.weight, 0) / 2;
  let seen = 0;
  for (const b of broke) {
    seen += b.weight;
    if (seen >= half) return b.age;
  }
  return null;
}

function median(values) {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

// The toughest starting year, and the toughest one at least ten years away from
// it, so the two named are different eras rather than neighbouring years.
function worstStarts(result) {
  const cycles = result.perCycle.map((c) => ({
    startYear: c.startYear,
    failedAge: c.failedAge,
    real: c.rows.map((r) => r.realBalance),
  }));
  const { order } = rankCycles(cycles, 'real');
  const other = order.find((c) => Math.abs(c.startYear - order[0].startYear) >= 10);
  return (other ? [order[0], other] : [order[0]]).map((c) => ({
    startYear: c.startYear,
    failedAge: c.failedAge,
    left: c.real.at(-1),
  }));
}

// `result` is simulate(toEngine(state), market, { perCycle: true }) and
// `combined` is combine(result, mortality, state).
//
// Returns { risk, brokeAge (null if never broke), lifeAge (life expectancy, no
// later than the end of the plan), medianLeft (today's dollars at lifeAge,
// histories that ran out counting as 0), worst: [{ startYear, failedAge, left }] }.
export function summarize(state, result, combined, mortality) {
  const { sex, health, retireAge, endAge, balance } = state;
  const alive = survival(mortality, { sex, health, age: retireAge, years: result.years.length });
  const lifeAge = Math.min(
    endAge,
    Math.round(retireAge + lifeExpectancy(mortality, health, sex, retireAge)),
  );
  // The balance on the day you reach lifeAge is where the year before it ended.
  const k = lifeAge - retireAge - 1;
  return {
    risk: combined.lifetimeRuin,
    brokeAge: typicalBrokeAge(result, alive),
    lifeAge,
    medianLeft: median(result.perCycle.map((c) => (k < 0 ? balance : c.rows[k].realBalance))),
    worst: worstStarts(result),
  };
}

const MAX_DELAY = 5;
const FLEX_CUTS = [10, 15, 20];
const SPEND_STEP = 1000;
const SPEND_TRIES = 25;
const MAX_SPEND_CUT = 0.25;

const dollars = (n) => `$${n / 1000}k`;

// Each lever is a list of ever bigger changes: { patch, text }.
function levers(state) {
  const spend = [];
  const most = Math.floor((state.spending * MAX_SPEND_CUT) / SPEND_STEP) * SPEND_STEP;
  const step = Math.max(1, Math.ceil(most / SPEND_STEP / SPEND_TRIES)) * SPEND_STEP;
  for (let cut = step; cut <= most; cut += step)
    spend.push({
      patch: { spending: state.spending - cut },
      text: `Spend ${dollars(cut)}/yr less`,
    });

  const oldest = Math.min(CORE.find((f) => f.id === 'retireAge').max, state.endAge - 1);
  const later = [];
  for (let years = 1; years <= MAX_DELAY && state.retireAge + years <= oldest; years++)
    later.push({
      patch: { retireAge: state.retireAge + years },
      text: `Retire ${years} ${years === 1 ? 'year' : 'years'} later`,
      note: 'Assumes the same savings. Anything extra you save would help more.',
    });

  const flex = FLEX_CUTS.filter((cut) => cut > state.flexCut).map((cut) => ({
    patch: { flexCut: cut },
    text: `Allow a ${cut}% spending cut in bad years`,
    note: `Applies while your savings are below ${state.flexThreshold}% of where they started.`,
  }));

  return [spend, later, flex];
}

// Up to one suggestion from each lever: the smallest change that gets back to
// 'good', or failing that the one that lowers the risk most. A change that does
// not lower the shown percentage is never offered. Each is
// { patch (state fields to set), label, note, risk }.
export function suggest(state, market, mortality, thresholds = THRESHOLDS) {
  const riskOf = (s) => {
    const engine = toEngine(s);
    return (
      engine && combine(simulate(engine, market, { perCycle: true }), mortality, s).lifetimeRuin
    );
  };
  const now = riskOf(state);
  if (now === null || whole(now) <= thresholds.caution) return [];
  const out = [];
  for (const lever of levers(state)) {
    let best = null;
    for (const option of lever) {
      const risk = riskOf({ ...state, ...option.patch });
      if (risk === null) continue;
      if (!best || risk < best.risk) best = { ...option, risk };
      if (level(risk, thresholds) === 'good') break;
    }
    if (best && whole(best.risk) < whole(now))
      out.push({
        patch: best.patch,
        label: `${best.text} → risk drops to ${riskText(best.risk)}`,
        note: best.note ?? '',
        risk: best.risk,
      });
  }
  return out;
}
