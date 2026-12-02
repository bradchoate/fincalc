// Stacked area chart for the compound interest calculator: what you put in on the bottom, the
// interest it has earned stacked on top. Pure (data in, strings out). rows: [{ year, contributions,
// totalContributed, totalInterest, balance }]. compound-app.js wires the hover and tap tooltip.
import { ageLabel, monthsText, yearLabel } from './compound.js';
import { milestones } from './compound-play.js';
import { spinLinesSvg } from './compound-spin.js';

const W = 720;
const H = 400;
const PAD = { l: 80, r: 20, t: 24, b: 36 };
const escape = (s) =>
  String(s).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
  );

// First year in which the interest earned so far passes everything put in, or null if it never does.
export function crossoverYear(rows) {
  const hit = rows.find((r) => r.totalInterest > r.totalContributed);
  return hit ? hit.year : null;
}

// The last year money is put in, when that is before the final year (contributions stop and the
// balance keeps compounding); null when contributions run to the end or never happen.
export function stopYear(rows) {
  const paid = rows.filter((r) => r.contributions > 0);
  const last = paid.length ? paid[paid.length - 1].year : null;
  return last !== null && last < rows[rows.length - 1].year ? last : null;
}

// Tooltip lines for one year; the same figures as that year's row in the table. After the stop
// year it also says that year's $0 contribution and the interest it earned.
export function compoundTip(row, fmt, stop = null, age = null) {
  const lines = [
    ['Balance', fmt(row.balance)],
    ['Put in to date', fmt(row.totalContributed)],
    ['Interest to date', fmt(row.totalInterest)],
  ];
  if (row.totalWithdrawn > 0) lines.push(['Taken out to date', fmt(row.totalWithdrawn)]);
  if (stop !== null && row.year > stop)
    lines.push(
      ['Put in this year', fmt(row.contributions)],
      ['Interest this year', fmt(row.interest)],
    );
  return {
    title: `Year ${yearLabel(row.year)}${age === null ? '' : ` \u00b7 age ${ageLabel(age, row.year)}`}`,
    lines,
  };
}

// Chart x position (0..1 across the plot) of each year, for snapping a pointer to the nearest year.
export function compoundPlot(rows) {
  const last = rows[rows.length - 1].year;
  return { left: PAD.l / W, right: (W - PAD.r) / W, last };
}

// Round axis ticks for 0..max: a step of 1, 2, 2.5 or 5 times a power of ten, giving about three to six
// intervals, with the top tick the first step at or above max.
export function niceTicks(max) {
  const raw = max / 6;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((c) => c >= raw);
  const count = Math.ceil(max / step - 1e-9);
  return Array.from({ length: count + 1 }, (_, i) => Number((i * step).toPrecision(12)));
}

// Compact axis label: $0, $500, $50k, $1.5M, $2.5B.
export function axisLabel(n) {
  const units = [
    [1e12, 'T'],
    [1e9, 'B'],
    [1e6, 'M'],
    [1e3, 'k'],
  ];
  const [size, suffix] = units.find(([u]) => n >= u) ?? [1, ''];
  return `$${Number((n / size).toFixed(2))}${suffix}`;
}

// Legend and the Future / Today's dollars switch above the chart. band is { lowRate, highRate } when the
// return range is shaded; basis is 'future' or 'today' (null leaves the switch out).
export function chartKeyHtml(band, basis) {
  const item = (cls, text) =>
    `<li><span class="cc-swatch ${cls}" aria-hidden="true"></span>${escape(text)}</li>`;
  const entries =
    item('cc-sw-put', 'What you put in') +
    item('cc-sw-int', 'Interest earned') +
    (band && band.label
      ? item('cc-sw-band', `Range: ${band.label}`)
      : band && band.lowRate !== undefined
        ? item('cc-sw-band', `Range at ${band.lowRate}%\u2013${band.highRate}% return`)
        : band
          ? item('cc-sw-band', 'Range of returns')
          : '');
  const btn = (value, label) =>
    `<button type="button" class="ghost" data-basis="${value}" aria-pressed="${basis === value}">${label}</button>`;
  const toggle =
    basis === null
      ? ''
      : `<div class="cc-basis no-print" role="group" aria-label="Show chart in">${btn('future', 'Future dollars')}${btn('today', "Today's dollars")}</div>`;
  return `<div class="cc-key"><ul class="cc-legend">${entries}</ul>${toggle}</div>`;
}

// band, when set, is { low, high } rows for the worst and best return (plus optional lowRate and highRate for the
// legend); it is shaded around the balance line. basis ('future' or 'today') adds the on-chart dollars switch.
// target, when set, is a goal balance drawn as a dashed line across the plot (the scale grows to include it).
export function compoundChartHtml(
  rows,
  fmt,
  band = null,
  basis = null,
  target = null,
  yearly = null,
  doubling = null,
  age = null,
  spin = null,
) {
  const last = rows[rows.length - 1];
  const xs = [0, ...rows.map((r) => r.year)];
  const put = [
    rows[0].totalContributed - rows[0].contributions,
    ...rows.map((r) => r.totalContributed),
  ];
  const bal = [put[0], ...rows.map((r, i) => Math.max(r.balance, put[i + 1]))];
  const edge = (b) => [put[0], ...b.map((r, i) => Math.max(r.balance, put[i + 1]))];
  const lowBal = band ? edge(band.low) : null;
  const highBal = band ? edge(band.high) : null;
  const ticks = niceTicks(
    Math.max(...bal, ...(highBal ?? []), ...(spin ? spin.flat() : []), target ?? 0, 1),
  );
  const yMax = ticks[ticks.length - 1];
  const sx = (x) => PAD.l + (x / last.year) * (W - PAD.l - PAD.r);
  const sy = (y) => H - PAD.b - (y / yMax) * (H - PAD.t - PAD.b);
  const f = (n) => n.toFixed(1);
  const line = (vals) => vals.map((v, i) => `${i ? 'L' : 'M'}${f(sx(xs[i]))},${f(sy(v))}`).join('');
  const base = `L${f(sx(last.year))},${f(sy(0))}L${f(sx(0))},${f(sy(0))}Z`;
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Growth by year chart" class="chart cc-chart">`;
  for (const y of ticks) {
    svg += `<line x1="${PAD.l}" x2="${W - PAD.r}" y1="${f(sy(y))}" y2="${f(sy(y))}" class="grid"/>`;
    svg += `<text x="${PAD.l - 8}" y="${f(sy(y) + 4)}" text-anchor="end" font-size="13">${escape(axisLabel(y))}</text>`;
  }
  const step = last.year <= 10 ? 1 : last.year <= 30 ? 5 : 10;
  for (let y = 0; y <= last.year; y += step) {
    svg += `<text x="${f(sx(y))}" y="${H - 12}" text-anchor="${y === 0 ? 'start' : 'middle'}" font-size="13">${age === null ? (y === 0 ? 'Today' : y) : y === 0 ? `Age ${age}` : ageLabel(age, y)}</text>`;
  }
  svg += `<text x="${W - PAD.r}" y="${H - 12}" text-anchor="end" font-size="13" class="cc-edge">${last.year % step === 0 ? '' : age === null ? `Year ${yearLabel(last.year)}` : `Age ${ageLabel(age, last.year)}`}</text>`;
  svg += `<clipPath id="cc-reveal"><rect class="cc-reveal" x="0" y="0" width="${W}" height="${H}"/></clipPath><g clip-path="url(#cc-reveal)">`;
  svg += `<path d="${line(bal)}${base}" style="fill:var(--series-2);fill-opacity:0.45;stroke:var(--series-2)" stroke-width="2"/>`;
  svg += `<path d="${line(put)}${base}" style="fill:var(--series-1);fill-opacity:0.6;stroke:var(--series-1)" stroke-width="2"/>`;
  if (spin) svg += spinLinesSvg(spin, xs, sx, sy);
  if (band) {
    const back = highBal
      .map((v, i) => `L${f(sx(xs[i]))},${f(sy(v))}`)
      .reverse()
      .join('');
    svg += `<path d="${line(lowBal)}${back}Z" class="cc-band" style="fill:var(--series-2);fill-opacity:0.25;stroke:var(--series-2)" stroke-width="1" stroke-dasharray="4 3"/>`;
  }
  svg += '</g>';
  const intY = band ? sy(lowBal[lowBal.length - 1]) + 40 : sy(bal[bal.length - 1]) + 20;
  if (band) {
    const end = f(sx(last.year) - 4);
    svg += `<text x="${end}" y="${f(sy(highBal[highBal.length - 1]) - 6)}" text-anchor="end" font-size="13" class="cc-band-label">${escape(fmt(band.high[band.high.length - 1].balance))}</text>`;
    svg += `<text x="${end}" y="${f(sy(lowBal[lowBal.length - 1]) + 18)}" text-anchor="end" font-size="13" class="cc-band-label">${escape(fmt(band.low[band.low.length - 1].balance))}</text>`;
  }
  svg += `<text x="${f(sx(last.year) - 10)}" y="${f(intY)}" text-anchor="end" font-size="14" font-weight="600" style="fill:var(--series-2)">Interest earned</text>`;
  svg += `<text x="${f(sx(last.year) - 10)}" y="${f(sy(put[put.length - 1]) - 8)}" text-anchor="end" font-size="14" font-weight="600" style="fill:var(--series-1)">What you put in</text>`;
  if (target !== null) {
    svg += `<line x1="${PAD.l}" x2="${W - PAD.r}" y1="${f(sy(target))}" y2="${f(sy(target))}" class="marker cc-target"/>`;
    svg += `<text x="${PAD.l + 8}" y="${f(sy(target) - 7)}" font-size="14" font-weight="600" class="cc-target-label">Goal ${escape(fmt(target))}</text>`;
  }
  const cross = crossoverYear(rows);
  const fits = (text) => text.length * 8 + 10;
  // Anchor a label on its preferred side of the line (left for want = -1), flipping to the other
  // side when it has no room there and the other has more; if neither fits, use the short text.
  const place = (x, full, short, want) => {
    const leftRoom = x - PAD.l;
    const rightRoom = W - PAD.r - x;
    const room = want < 0 ? leftRoom : rightRoom;
    const other = want < 0 ? rightRoom : leftRoom;
    const flip = room < fits(full) && other > room;
    const side = flip ? -want : want;
    const avail = flip ? other : room;
    return { right: side > 0, text: avail >= fits(full) ? full : short };
  };
  // A second label this close to the first would collide with it, so it drops one row.
  // Label boxes already on the chart, so the doubling labels can keep clear of them.
  const taken = [];
  const textBox = (x, y, anchor, text, size = 14) => {
    const w = text.length * (size * 0.66) + 4;
    const x0 = anchor === 'end' ? x - w : anchor === 'middle' ? x - w / 2 : x;
    return { x0, x1: x0 + w, y0: y - size, y1: y + 4 };
  };
  const lineBox = (x) => ({ x0: x - 2, x1: x + 2, y0: PAD.t, y1: sy(0) });
  const disc = (x, y, r) => ({ x0: x - r, x1: x + r, y0: y - r, y1: y + r });
  // True when a drawn line (balance or what you put in) passes through the box.
  const onLine = (b, vals) =>
    vals.some((v, i) => {
      if (i === 0) return false;
      const ax = sx(xs[i - 1]);
      const ay = sy(vals[i - 1]);
      const bx = sx(xs[i]);
      const by = sy(v);
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 2));
      for (let k = 0; k <= n; k++) {
        const x = ax + ((bx - ax) * k) / n;
        const y = ay + ((by - ay) * k) / n;
        if (x >= b.x0 - 2 && x <= b.x1 + 2 && y >= b.y0 - 2 && y <= b.y1 + 2) return true;
      }
      return false;
    });
  const hits = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  taken.push(
    textBox(sx(last.year) - 10, intY, 'end', 'Interest earned'),
    textBox(sx(last.year) - 10, sy(put[put.length - 1]) - 8, 'end', 'What you put in'),
  );
  if (band)
    taken.push(
      textBox(
        sx(last.year) - 4,
        sy(highBal[highBal.length - 1]) - 6,
        'end',
        fmt(band.high[band.high.length - 1].balance),
        13,
      ),
      textBox(
        sx(last.year) - 4,
        sy(lowBal[lowBal.length - 1]) + 18,
        'end',
        fmt(band.low[band.low.length - 1].balance),
        13,
      ),
    );
  if (target !== null)
    taken.push(textBox(PAD.l + 8, sy(target) - 7, 'start', `Goal ${fmt(target)}`));
  const stacked = yearly !== null && cross !== null && Math.abs(sx(cross) - sx(yearly)) < 150;
  if (yearly !== null) {
    const row = rows.find((x) => x.year === yearly);
    const cx = sx(yearly);
    const cy = sy(row.totalContributed);
    const { right, text } = place(
      cx,
      `Yearly: year ${yearLabel(yearly)}`,
      `Yr ${yearLabel(yearly)}`,
      -1,
    );
    svg += `<line x1="${f(cx)}" x2="${f(cx)}" y1="${PAD.t}" y2="${f(sy(0))}" class="marker cc-year-line"/>`;
    taken.push(lineBox(cx));
    svg += `<circle cx="${f(cx)}" cy="${f(cy)}" r="6" class="cc-year-dot"/>`;
    svg += `<text x="${f(cx + (right ? 10 : -10))}" y="${PAD.t + 12}" text-anchor="${right ? 'start' : 'end'}" font-size="14" font-weight="600" class="cc-year-label">${text}</text>`;
    taken.push(textBox(cx + (right ? 10 : -10), PAD.t + 12, right ? 'start' : 'end', text));
  }
  if (cross !== null) {
    const cx = sx(cross);
    taken.push(lineBox(cx));
    svg += `<line x1="${f(cx)}" x2="${f(cx)}" y1="${PAD.t}" y2="${f(sy(0))}" class="marker cc-cross"/>`;
    // With only one crossover the numbered milestone names it; beside the yearly one it keeps its label.
    if (yearly !== null) {
      const { right, text } = place(
        cx,
        `In total: year ${yearLabel(cross)}`,
        `Total: ${yearLabel(cross)}`,
        1,
      );
      svg += `<circle cx="${f(cx)}" cy="${f(sy(rows.find((x) => x.year === cross).totalContributed))}" r="6" class="cc-cross-dot"/>`;
      svg += `<text x="${f(cx + (right ? 10 : -10))}" y="${PAD.t + (stacked ? 30 : 12)}" text-anchor="${right ? 'start' : 'end'}" font-size="14" font-weight="600" class="cc-cross-label">${text}</text>`;
      taken.push(
        textBox(
          cx + (right ? 10 : -10),
          PAD.t + (stacked ? 30 : 12),
          right ? 'start' : 'end',
          text,
        ),
      );
    }
  }
  const stop = stopYear(rows);
  if (stop !== null) {
    const sxp = sx(stop);
    const full = `Contributions stop after year ${stop}`;
    const leftRoom = sxp - PAD.l;
    const rightRoom = W - PAD.r - sxp;
    const right = leftRoom < full.length * 8 + 10 && rightRoom > leftRoom;
    const text =
      (right ? rightRoom : leftRoom) >= full.length * 8 + 10 ? full : `Stop: year ${stop}`;
    taken.push(lineBox(sxp));
    svg += `<line x1="${f(sxp)}" x2="${f(sxp)}" y1="${PAD.t}" y2="${f(sy(0))}" class="marker cc-stop"/>`;
    svg += `<circle cx="${f(sxp)}" cy="${f(sy(rows.find((x) => x.year === stop).totalContributed))}" r="6" class="cc-stop-dot"/>`;
    svg += `<text x="${f(sxp + (right ? 10 : -10))}" y="${PAD.t + (stacked ? 48 : 30)}" text-anchor="${right ? 'start' : 'end'}" font-size="14" font-weight="600" class="cc-stop-label">${text}</text>`;
    taken.push(
      textBox(sxp + (right ? 10 : -10), PAD.t + (stacked ? 48 : 30), right ? 'start' : 'end', text),
    );
  }
  // One numbered dot and list entry per milestone year; two milestones in a year share both.
  const groups = [];
  for (const m of milestones(rows)) {
    const g = groups.find((x) => x.year === m.year);
    if (g) g.texts.push(m.text);
    else groups.push({ year: m.year, texts: [m.text] });
  }
  // Doubling markers on the balance line. Labels go from the largest multiple down; one that would
  // hit another label or leave the plot is dropped and its dot kept. Narrow screens hide them all.
  const dots = doubling ? doubling.points : [];
  for (const g of groups) {
    const row = rows.find((x) => x.year === g.year);
    taken.push(disc(sx(g.year), sy(Math.max(row.balance, row.totalContributed)), 12));
  }
  for (const d of dots) taken.push(disc(sx(d.year), sy(d.amount), 7));
  for (const d of [...dots].reverse()) {
    const cx = sx(d.year);
    const cy = sy(d.amount);
    const text = `${d.multiple}\u00d7 \u00b7 ${d.year.toFixed(1)} yrs`;
    const spots = [
      ['start', cx + 9, cy - 9],
      ['end', cx - 9, cy - 9],
      ['start', cx + 9, cy + 20],
      ['end', cx - 9, cy + 20],
    ];
    const spot = spots
      .map(([anchor, x, y]) => ({ anchor, x, y, box: textBox(x, y, anchor, text, 13) }))
      .find(
        (c) =>
          c.box.x0 >= PAD.l &&
          c.box.x1 <= W - PAD.r &&
          c.box.y0 >= PAD.t &&
          c.box.y1 <= sy(0) &&
          !taken.some((t) => hits(t, c.box)) &&
          !onLine(c.box, bal) &&
          !onLine(c.box, put),
      );
    if (spot) taken.push(spot.box);
    svg += `<g class="cc-dbl" data-multiple="${d.multiple}" aria-hidden="true"><circle class="cc-dbl-dot" cx="${f(cx)}" cy="${f(cy)}" r="6"/>${spot ? `<text class="cc-dbl-label" x="${f(spot.x)}" y="${f(spot.y)}" text-anchor="${spot.anchor}" font-size="13" font-weight="600">${text}</text>` : ''}</g>`;
  }
  groups.forEach((g, i) => {
    const row = rows.find((x) => x.year === g.year);
    const cx = f(sx(g.year));
    const cy = f(sy(Math.max(row.balance, row.totalContributed)));
    svg += `<g class="cc-ms" data-year="${g.year}" aria-hidden="true"><circle cx="${cx}" cy="${cy}" r="11"/><text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central" font-size="12" font-weight="700">${i + 1}</text></g>`;
  });
  svg += `<line class="crosshair cc-hover-line cc-off" x1="0" x2="0" y1="${PAD.t}" y2="${f(sy(0))}"/>`;
  svg += `<circle class="cc-hover-dot cc-off" r="5" cx="0" cy="0"/>`;
  svg += '</svg>';
  const xy = rows.map((r) => ({ year: r.year, x: sx(r.year) / W, y: sy(r.balance) / H }));
  const totalText =
    cross === null
      ? 'Interest earned does not pass what you put in within this period.'
      : `Interest earned passes what you put in during year ${yearLabel(cross)}.`;
  const crossText =
    yearly === null
      ? totalText
      : `Each year's interest first passes that year's contributions in year ${yearLabel(yearly)}. ${totalText}`;
  const stopText =
    stop === null
      ? ''
      : ` Contributions stop after year ${stop}, so what you put in stays flat from there while the interest keeps growing.`;
  const bandText = band
    ? ` The shaded band around the balance runs from ${fmt(band.low[band.low.length - 1].balance)} at the ${band.label ? '10th percentile' : 'lower return'} to ${fmt(band.high[band.high.length - 1].balance)} at the ${band.label ? '90th percentile' : 'higher return'} in year ${yearLabel(last.year)}.`
    : '';
  const targetText =
    target === null
      ? ''
      : ` A dashed line marks your goal of ${fmt(target)}, which the balance ${last.balance >= target ? 'reaches' : 'does not reach'} by year ${yearLabel(last.year)}.`;
  const doublingText = dots.length
    ? ` Your balance reaches ${dots.map((d) => `${d.multiple} times your starting balance at ${d.year.toFixed(1)} years`).join(', ')}, marked on the line.`
    : '';
  const spinText = spin
    ? ` Faint lines show ${spin.length} simulated market histories around it.`
    : '';
  const description = `Stacked area chart over ${monthsText(Math.round(last.year * 12))}. What you put in grows to ${fmt(last.totalContributed)} and the interest earned on top of it reaches ${fmt(last.totalInterest)}, for a balance of ${fmt(last.balance)} in year ${yearLabel(last.year)}. ${crossText}${stopText}${bandText}${targetText}${doublingText}${spinText} ${age === null ? '' : ` The horizontal axis is your age, starting at ${age} today.`} The full values for every year are in the table below.`;
  const play = `<div class="cc-play no-print"><button type="button" class="ghost cc-play-btn">Play</button><button type="button" class="ghost cc-skip-btn" disabled>Skip to end</button><span class="cc-readout" aria-hidden="true"></span></div>`;
  const msList = groups.length
    ? `<ol class="cc-ms-list">${groups.map((g) => `<li data-year="${g.year}"><strong>Year ${yearLabel(g.year)}:</strong> ${escape(g.texts.join('; '))}</li>`).join('')}</ol>`
    : '';
  return `<figure class="m-chart cc-figure">${chartKeyHtml(band, basis)}${play}<div class="cc-spin-row no-print"><button type="button" class="ghost cc-spin-btn">${spin ? 'Spin again' : 'Spin the market'}</button></div><div class="cc-wrap" id="compound-chart" tabindex="0" data-points="${escape(JSON.stringify(xy))}" aria-describedby="compound-chart-desc">${svg}<div class="cc-tip" hidden></div><p class="cc-pop" hidden></p></div>${msList}${doubling ? doublingListHtml(doubling, fmt) : ''}<p class="visually-hidden" id="compound-chart-desc">${escape(description)}</p></figure>`;
}

// The list under the chart: one row per doubling with the dollars it added (each is twice the one
// before) and the new total, the last six when there are more, and the next one past the term.
// doubling is the result of doublingPlan; with nothing to mark it is the plan's one-line reason.
export function doublingListHtml(d, fmt) {
  if (!d.points.length) return d.empty ? `<p class="cc-dbl-empty">${escape(d.empty)}</p>` : '';
  const shown = d.points.slice(-6);
  const earlier = d.points.length - shown.length;
  const add = (p) => p.amount / 2;
  const widest = add(shown[shown.length - 1]);
  const rows = shown
    .map(
      (p) =>
        `<li><span class="cc-dbl-name"><strong>${p.multiple}\u00d7</strong> at ${p.year.toFixed(1)} years</span><span class="cc-dbl-bar" style="width:${Math.max(4, (add(p) / widest) * 100).toFixed(1)}%"></span><span class="cc-dbl-amt">+${escape(fmt(add(p)))} to ${escape(fmt(p.amount))}</span></li>`,
    )
    .join('');
  const next = d.next
    ? `<p class="cc-dbl-next">Next: ${d.next.multiple}\u00d7 at ${d.next.year.toFixed(1)} years, past your term.</p>`
    : '';
  return `<div class="cc-dbl-list"><h3>Each doubling adds twice the dollars of the one before</h3>${earlier > 0 ? `<p class="cc-dbl-earlier">Plus ${earlier} earlier doubling${earlier === 1 ? '' : 's'}</p>` : ''}<ul>${rows}</ul>${next}</div>`;
}

// Two lines on one chart: the balance starting now against starting later, from c.nowLine and
// c.laterLine (compareStartingLater). The later line sits flat until it starts. A clip rectangle
// (.cc-cmp-reveal) lets Play draw the two as a race.
export function compareChartHtml(c, fmt) {
  const last = c.nowLine[c.nowLine.length - 1].t;
  const ticks = niceTicks(
    Math.max(...c.nowLine.map((p) => p.balance), ...c.laterLine.map((p) => p.balance), 1),
  );
  const yMax = ticks[ticks.length - 1];
  const sx = (x) => PAD.l + (x / last) * (W - PAD.l - PAD.r);
  const sy = (y) => H - PAD.b - (Math.max(y, 0) / yMax) * (H - PAD.t - PAD.b);
  const f = (n) => n.toFixed(1);
  const line = (pts) =>
    pts.map((p, i) => `${i ? 'L' : 'M'}${f(sx(p.t))},${f(sy(p.balance))}`).join('');
  const label = `Start now ends with ${fmt(c.now.futureValue)}; starting ${monthsText(c.waitMonths)} later ends with ${fmt(c.later.futureValue)}.`;
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${escape(label)}" class="chart cc-chart cc-cmp-chart">`;
  for (const y of ticks) {
    svg += `<line x1="${PAD.l}" x2="${W - PAD.r}" y1="${f(sy(y))}" y2="${f(sy(y))}" class="grid"/>`;
    svg += `<text x="${PAD.l - 8}" y="${f(sy(y) + 4)}" text-anchor="end" font-size="13">${escape(axisLabel(y))}</text>`;
  }
  const step = last <= 10 ? 1 : last <= 30 ? 5 : 10;
  for (let y = 0; y <= last + 1e-9; y += step) {
    svg += `<text x="${f(sx(y))}" y="${H - 12}" text-anchor="${y === 0 ? 'start' : 'middle'}" font-size="13">${y === 0 ? 'Today' : y}</text>`;
  }
  svg += `<clipPath id="cc-cmp-reveal"><rect class="cc-cmp-reveal" x="0" y="0" width="${W}" height="${H}"/></clipPath><g clip-path="url(#cc-cmp-reveal)">`;
  svg += `<path d="${line(c.nowLine)}" fill="none" style="stroke:var(--series-1)" stroke-width="3"/>`;
  svg += `<path d="${line(c.laterLine)}" fill="none" style="stroke:var(--series-2)" stroke-width="3" stroke-dasharray="7 4"/>`;
  svg += '</g>';
  const endX = f(sx(last) - 8);
  svg += `<text x="${endX}" y="${f(sy(c.now.futureValue) - 8)}" text-anchor="end" font-size="14" font-weight="600" style="fill:var(--series-1)">Start now ${escape(fmt(c.now.futureValue))}</text>`;
  svg += `<text x="${endX}" y="${f(sy(c.later.futureValue) + 20)}" text-anchor="end" font-size="14" font-weight="600" style="fill:var(--series-2)">Start later ${escape(fmt(c.later.futureValue))}</text>`;
  svg += '</svg>';
  return `<div class="cc-cmp-figure">${svg}</div>`;
}
