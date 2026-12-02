// "Spin the market": about 50 simulated return histories drawn onto the growth chart as faint lines,
// with a plain-language summary of how far apart they land. Pure (inputs in, data or strings out).
import { inTodaysDollars, simulateCompound } from './compound.js';

export const SPIN_PATHS = 50;

const escape = (s) =>
  String(s).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
  );

// Standard normal draws (Box-Muller) from a uniform source.
const normal = (rand) => () =>
  Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());

// The plan run `count` times with a random return each year, drawn the way marketSimulation does: a
// year grows by (1 + return) x exp(volatility x Z - volatility^2 / 2), so the average stays at the
// stated return. Each path is the balance at the start and at every year-end, in the dollars the
// results are shown in. rand is a uniform [0, 1) source; each spin passes Math.random, so each spin
// differs. Null when no volatility is set.
export function spinPaths(v, count = SPIN_PATHS, rand = Math.random) {
  if (!(v.volatility > 0)) return null;
  const sigma = v.volatility / 100;
  const draw = normal(rand);
  const today = v.basis === 'today';
  const paths = [];
  for (let i = 0; i < count; i++) {
    const rates = [];
    const r = simulateCompound(v, (y) => {
      while (rates.length < y)
        rates.push(100 * ((1 + v.rate / 100) * Math.exp(sigma * draw() - (sigma * sigma) / 2) - 1));
      return rates[y - 1];
    });
    const shown = today ? inTodaysDollars(r, v.inflation) : r;
    const start = shown.years[0].totalContributed - shown.years[0].contributions;
    paths.push([start, ...shown.years.map((y) => y.balance)]);
  }
  return paths;
}

// The ending balances of the paths: median, a bad case (10th percentile) and a good case (90th),
// and the share of paths ending at or above the target (null when no target is set).
export function spinSummary(paths, target = null) {
  const ends = paths.map((p) => p[p.length - 1]).sort((a, b) => a - b);
  const pick = (p) => ends[Math.min(ends.length - 1, Math.floor((p / 100) * ends.length))];
  const hits = target > 0 ? ends.filter((b) => b >= target).length : null;
  return {
    count: ends.length,
    low: pick(10),
    mid: pick(50),
    high: pick(90),
    hitShare: hits === null ? null : hits / ends.length,
    hits,
  };
}

// Faint chart lines, one per path. sx and sy map a year and a balance to chart coordinates; xs are the
// years (0 first). pathLength 1 lets the draw-on animation (.cc-spin-anim) work for any line length.
export function spinLinesSvg(paths, xs, sx, sy) {
  const d = (p) =>
    p.map((b, i) => `${i ? 'L' : 'M'}${sx(xs[i]).toFixed(1)},${sy(b).toFixed(1)}`).join('');
  const lines = paths
    .map((p, i) => `<path class="cc-spin-line" pathLength="1" style="--i:${i}" d="${d(p)}"/>`)
    .join('');
  return `<g class="cc-spin" aria-hidden="true">${lines}</g>`;
}

// Plain-language summary under the chart. unit is the dollars note (e.g. " (today's dollars)").
export function spinSummaryHtml(s, fmt, term, target = null, unit = '') {
  const goal =
    s.hitShare === null
      ? ''
      : ` ${s.hits} of ${s.count} spins (${Math.round(s.hitShare * 100)}%) reached your goal of ${escape(fmt(target))}.`;
  return `<p class="m-strip cc-spin-summary" id="compound-spin-summary">In this spin of ${s.count} possible market histories, after ${escape(term)} a typical one ends near <strong>${escape(fmt(s.mid))}</strong>. A bad run (1 in 10 do worse) ends below <strong>${escape(fmt(s.low))}</strong>, and a good run (1 in 10 do better) ends above <strong>${escape(fmt(s.high))}</strong>${escape(unit)}.${goal} Spin again for a different set.</p>`;
}
