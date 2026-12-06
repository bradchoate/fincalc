// The retirement outcome chart: a stacked "rich / broke / dead" chart by age,
// a second view with every historical cycle, and the controls around them. The
// SVG builders are pure and carry their own colours, so the picture on screen
// and the downloaded PNG are the same drawing; createChart() is the only part
// that touches the DOM.
import {
  BANDS,
  cycleSentence,
  dollarsText,
  money,
  pointSentence,
  rankCycles,
  shares,
  tableData,
} from './retire-chart-data.js';

// Colour-blind checked in both themes; the band names beside the chart and the
// hatching on "broke" mean nothing rests on colour alone.
const THEMES = {
  light: {
    surface: '#ffffff',
    text: '#191919',
    muted: '#555555',
    grid: '#d9d9d9',
    other: '#8a8f98',
    median: '#1b6ec2',
    best: '#1e7040',
    worst: '#b3261e',
    bands: {
      broke: '#b3261e',
      under1: '#f6bd16',
      under2: '#5fb878',
      under5: '#2b8446',
      over5: '#12522a',
      dead: '#d5d9de',
    },
  },
  dark: {
    surface: '#12151c',
    text: '#e6e9ef',
    muted: '#9aa4b2',
    grid: '#2f3744',
    other: '#7b8494',
    median: '#7dbbf5',
    best: '#5ccf86',
    worst: '#ff8a95',
    bands: {
      broke: '#e5484d',
      under1: '#e8a323',
      under2: '#8be0ab',
      under5: '#43aa6c',
      over5: '#207049',
      dead: '#3a4250',
    },
  },
};

const FONT = 'system-ui, sans-serif';
const LABEL_GAP = 14;
const f = (n) => n.toFixed(1);
const escape = (s) =>
  String(s).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
  );
const text = (x, y, content, fill, extra = '') =>
  `<text${extra} x="${f(x)}" y="${f(y)}" font-family="${FONT}" font-size="12" fill="${fill}">${escape(content)}</text>`;

// Keeps right-edge labels at least LABEL_GAP apart and inside the chart.
// `wanted` is ascending.
function spread(wanted, lo, hi) {
  const out = [...wanted];
  for (let i = 0; i < out.length; i++)
    out[i] = Math.max(out[i], i ? out[i - 1] + LABEL_GAP : lo, lo);
  for (let i = out.length - 1; i >= 0; i--)
    out[i] = Math.min(out[i], i === out.length - 1 ? hi : out[i + 1] - LABEL_GAP);
  return out;
}

function frame(model, { width, height }, left, right) {
  const box = { left, right: width - right, top: 8, bottom: height - 24 };
  const ages = model.points.map((p) => p.age);
  const first = ages[0];
  const last = ages.at(-1);
  const x = (age) => box.left + ((age - first) / (last - first || 1)) * (box.right - box.left);
  return { box, ages, first, last, x };
}

// The first and last age, and round ages between that do not crowd them.
function ageAxis({ box, first, last, x }, theme) {
  const step = last - first > 25 ? 10 : 5;
  const ticks = [first];
  for (let a = Math.ceil(first / step) * step; a < last; a += step)
    if (x(a) - x(first) >= 30 && x(last) - x(a) >= 30) ticks.push(a);
  ticks.push(last);
  return ticks
    .map((a, i) => {
      const anchor = i === 0 ? 'start' : i === ticks.length - 1 ? 'end' : 'middle';
      const label = i === 0 ? `Age ${a}` : String(a);
      return text(x(a), box.bottom + 16, label, theme.muted, ` text-anchor="${anchor}"`);
    })
    .join('');
}

const open = (width, height) =>
  `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true" focusable="false">`;

// opts: width, height (px), mode ('real' | 'nominal'), hideDead, dark, and
// optionally values (the shares per point, used to animate between two plans).
export function stackedSvg(model, opts) {
  const theme = THEMES[opts.dark ? 'dark' : 'light'];
  const values = opts.values ?? model.points.map((p) => shares(p, opts.mode, opts.hideDead));
  const fr = frame(model, opts, 42, 98);
  const { box, ages, x } = fr;
  const y = (v) => box.bottom - v * (box.bottom - box.top);
  const bands = BANDS.filter((b) => !(opts.hideDead && b.key === 'dead'));

  let svg = open(opts.width, opts.height);
  svg += `<defs><pattern id="retire-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="${theme.bands.broke}"/><line x1="0" y1="0" x2="0" y2="6" stroke="${theme.surface}" stroke-width="1.5" opacity="0.55"/></pattern></defs>`;

  const floor = values.map(() => 0);
  const ends = [];
  for (const b of bands) {
    const top = values.map((v, i) => floor[i] + v[b.key]);
    const upper = top.map((v, i) => `${i ? 'L' : 'M'}${f(x(ages[i]))},${f(y(v))}`).join('');
    const lower = floor
      .map((v, i) => `L${f(x(ages[i]))},${f(y(v))}`)
      .reverse()
      .join('');
    const fill = b.key === 'broke' ? 'url(#retire-hatch)' : theme.bands[b.key];
    svg += `<path d="${upper}${lower}Z" fill="${fill}"/>`;
    // A thin gap in the page colour separates the bands.
    svg += `<path d="${upper}" fill="none" stroke="${theme.surface}" stroke-width="1"/>`;
    ends.push({ ...b, mid: y((floor.at(-1) + top.at(-1)) / 2) });
    top.forEach((v, i) => (floor[i] = v));
  }

  for (const v of [0, 0.25, 0.5, 0.75, 1]) {
    svg += `<line x1="${box.left - 4}" x2="${box.left}" y1="${f(y(v))}" y2="${f(y(v))}" stroke="${theme.muted}"/>`;
    svg += text(box.left - 6, y(v) + 4, `${v * 100}%`, theme.muted, ' text-anchor="end"');
  }
  svg += ageAxis(fr, theme);

  // Each band is named where it ends, in place of a legend.
  ends.reverse();
  const ys = spread(
    ends.map((e) => e.mid),
    box.top + 4,
    box.bottom - 4,
  );
  ends.forEach((e, i) => {
    const at = box.right;
    svg += `<path d="M${f(at)},${f(e.mid)}L${f(at + 8)},${f(ys[i])}" stroke="${theme.muted}" fill="none"/>`;
    svg += `<rect x="${f(at + 8)}" y="${f(ys[i] - 5)}" width="10" height="10" rx="2" fill="${e.key === 'broke' ? 'url(#retire-hatch)' : theme.bands[e.key]}" stroke="${theme.muted}" stroke-width="0.5"/>`;
    svg += text(at + 21, ys[i] + 4, e.label, theme.text, ` data-band="${e.key}"`);
  });
  svg += '</svg>';
  return { svg, box, x: ages.map(x) };
}

// Every historical cycle's balance by age, with best, median and worst picked out.
export function spaghettiSvg(model, opts) {
  const theme = THEMES[opts.dark ? 'dark' : 'light'];
  const { mode } = opts;
  const fr = frame(model, opts, 54, 90);
  const { box, ages, x } = fr;
  const ranked = rankCycles(model.cycles, mode);
  let max = 0;
  for (const c of model.cycles) for (const v of c[mode]) max = Math.max(max, v);
  max = max || 1;
  const y = (v) => box.bottom - (v / max) * (box.bottom - box.top);
  const paths = model.cycles.map((c) =>
    c[mode].map((v, i) => `${i ? 'L' : 'M'}${f(x(ages[i]))},${f(y(v))}`).join(''),
  );

  let svg = open(opts.width, opts.height);
  for (let i = 0; i <= 4; i++) {
    const v = (max * i) / 4;
    svg += `<line x1="${box.left}" x2="${box.right}" y1="${f(y(v))}" y2="${f(y(v))}" stroke="${theme.grid}"/>`;
    svg += text(box.left - 6, y(v) + 4, money(v), theme.muted, ' text-anchor="end"');
  }
  for (const d of paths)
    svg += `<path data-cycle="" d="${d}" fill="none" stroke="${theme.other}" stroke-width="1" opacity="0.3"/>`;

  const picked = [
    { name: 'Best', cycle: ranked.best, color: theme.best, width: 2.5, dash: '' },
    { name: 'Median', cycle: ranked.median, color: theme.median, width: 3, dash: '' },
    {
      name: 'Worst',
      cycle: ranked.worst,
      color: theme.worst,
      width: 2.5,
      dash: ' stroke-dasharray="6 4"',
    },
  ];
  for (const p of picked) {
    svg += `<path d="${paths[model.cycles.indexOf(p.cycle)]}" fill="none" stroke="${p.color}" stroke-width="${p.width}"${p.dash}/>`;
    p.end = y(p.cycle[mode].at(-1));
  }
  picked.sort((a, b) => a.end - b.end);
  const ys = spread(
    picked.map((p) => p.end),
    box.top + 4,
    box.bottom - 4,
  );
  picked.forEach((p, i) => {
    svg += `<path d="M${f(box.right)},${f(p.end)}L${f(box.right + 8)},${f(ys[i])}" stroke="${p.color}" stroke-width="2" fill="none"/>`;
    svg += text(box.right + 11, ys[i] + 4, `${p.name} ${p.cycle.startYear}`, theme.text);
  });
  svg += ageAxis(fr, theme);
  // Filled in with whichever cycle is being looked at.
  svg += `<path data-focus="" d="" fill="none" stroke="${theme.text}" stroke-width="2"/>`;
  svg += '</svg>';
  return { svg, box, x: ages.map(x), y, paths };
}

// Breaks "a · b · c" into lines no longer than `max` characters.
function wrap(line, max) {
  const lines = [''];
  for (const part of line.split(' · ')) {
    const joined = lines.at(-1) ? `${lines.at(-1)} · ${part}` : part;
    if (joined.length <= max || !lines.at(-1)) lines[lines.length - 1] = joined;
    else lines.push(part);
  }
  return lines;
}

const VIEW_TITLES = {
  outcomes: 'Chance of each outcome by age',
  histories: 'Portfolio balance in every historical cycle',
};

// The chart as a standalone image: the headline and key inputs above it.
export function exportSvg(model, { view, mode, hideDead, title, details }) {
  const width = 800;
  const chartHeight = 440;
  const lines = wrap(details, 100);
  const chartTop = 64 + lines.length * 18 + 8;
  const height = chartTop + chartHeight + 28;
  const draw = view === 'histories' ? spaghettiSvg : stackedSvg;
  const chart = draw(model, { width: width - 32, height: chartHeight, mode, hideDead });
  const t = THEMES.light;
  const line = (y, content, size, fill, weight = 400) =>
    `<text x="16" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${fill}">${escape(content)}</text>`;
  const note = `${VIEW_TITLES[view]}${hideDead && view === 'outcomes' ? ', of those still alive' : ''} · ${dollarsText(mode)} · historical results, not a forecast`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">` +
    `<rect width="${width}" height="${height}" fill="${t.surface}"/>` +
    line(34, title, 22, t.text, 700) +
    lines.map((l, i) => line(60 + i * 18, l, 14, t.muted)).join('') +
    chart.svg.replace('<svg ', `<svg x="16" y="${chartTop}" `) +
    line(height - 10, note, 12, t.muted) +
    '</svg>';
  return { svg, width, height };
}

async function download({ svg, width, height }) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('no image'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = width * 2;
    canvas.height = height * 2;
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    const png = await new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no image'))), 'image/png'),
    );
    const a = document.createElement('a');
    a.href = URL.createObjectURL(png);
    a.download = 'will-my-money-last.png';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const ANIMATE_MS = 250;

const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
const button = (label, props = {}) =>
  el('button', { type: 'button', className: 'ghost', textContent: label, ...props });

// The size the chart is drawn at on paper, whatever the screen it was printed from.
const PRINT_SIZE = { width: 660, height: 320 };

// Builds the chart inside `root`. onDollars(real) is called when the dollars
// toggle is pressed; the page owns that choice and passes it back to update().
// `initial` is the view to start in, { view, hideDead, table }, and onView is
// called with the same shape whenever the reader changes it.
// Returns { update(model, { real, title, details }), hide() }.
export function createChart(root, { onDollars, onView, initial }) {
  let model = null;
  let info = { title: '', details: '' };
  let view = initial.view;
  let mode = 'real';
  let hideDead = initial.hideDead;
  let printing = false;
  let drawn = null; // what stackedSvg / spaghettiSvg returned for the plot on screen
  let shown = null; // { ages, values } on screen, to animate from
  let active = null; // { age: point index, cycle: index } under the crosshair
  let frameId = 0;

  const dark = matchMedia('(prefers-color-scheme: dark)');
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  const heading = el('h2', { id: 'retire-chart-title', textContent: 'Rich, broke or dead?' });
  const tabs = [
    ['outcomes', 'Outcomes by age'],
    ['histories', 'Every history'],
  ].map(([id, label]) => {
    const tab = button(label, { id: `retire-tab-${id}`, role: 'tab' });
    tab.dataset.view = id;
    tab.setAttribute('aria-controls', 'retire-panel');
    tab.addEventListener('click', () => show(id));
    return tab;
  });
  const tablist = el('div', { className: 'retire-chips', role: 'tablist' }, ...tabs);
  tablist.setAttribute('aria-label', 'Chart view');
  tablist.addEventListener('keydown', (e) => {
    const i = tabs.indexOf(e.target);
    const next = {
      ArrowRight: (i + 1) % tabs.length,
      ArrowLeft: (i + tabs.length - 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[e.key];
    if (i < 0 || next === undefined) return;
    e.preventDefault();
    show(tabs[next].dataset.view);
    tabs[next].focus();
  });

  const hideButton = button('Hide passed away');
  hideButton.addEventListener('click', () => {
    hideDead = !hideDead;
    render({ animate: true });
    report();
  });
  const dollarButtons = [
    ["Today's $", true],
    ['Nominal $', false],
  ].map(([label, real]) => {
    const b = button(label);
    b.dataset.real = String(real);
    b.addEventListener('click', () => onDollars(real));
    return b;
  });
  const toggles = el('div', { className: 'retire-chips', role: 'group' }, hideButton);
  // The pair wraps as one, so the two choices stay side by side.
  toggles.append(el('span', { className: 'retire-segment' }, ...dollarButtons));
  toggles.setAttribute('aria-label', 'Chart options');

  const plot = el('div', { className: 'retire-plot', tabIndex: 0, role: 'group' });
  const canvas = el('div', { className: 'retire-canvas' });
  const cross = el('div', { className: 'retire-cross', hidden: true });
  const tip = el('div', { className: 'retire-tip', hidden: true });
  tip.setAttribute('aria-hidden', 'true');
  plot.append(canvas, cross, tip);
  const live = el('p', { className: 'visually-hidden', role: 'status' });
  const note = el('p', { className: 'field-note' });

  const table = el('div', { className: 'retire-table', tabIndex: 0, role: 'region' });
  table.setAttribute('aria-label', 'Chart data table');
  const details = el('details', {}, el('summary', { textContent: 'Show the data as a table' }));
  details.append(table);
  details.open = initial.table;
  const report = () => onView({ view, hideDead, table: details.open });
  details.addEventListener('toggle', () => {
    renderTable();
    report();
  });

  const status = el('span', { role: 'status' });
  const save = button('Download PNG');
  save.addEventListener('click', async () => {
    status.textContent = '';
    try {
      await download(exportSvg(model, { view, mode, hideDead, ...info }));
    } catch {
      status.textContent = 'Could not make the image on this browser.';
    }
  });

  const panel = el('div', { id: 'retire-panel', role: 'tabpanel' }, toggles, plot, live, note);
  root.setAttribute('aria-labelledby', heading.id);
  root.replaceChildren(
    heading,
    tablist,
    panel,
    details,
    el('p', { className: 'm-actions' }, save, status),
  );

  function size() {
    if (printing) return PRINT_SIZE;
    const width = Math.round(canvas.clientWidth) || 343;
    return { width, height: Math.round(Math.min(440, Math.max(280, width * 0.6))) };
  }

  function paint(opts) {
    const draw = view === 'histories' ? spaghettiSvg : stackedSvg;
    drawn = draw(model, opts);
    canvas.innerHTML = drawn.svg;
  }

  function render({ animate = false } = {}) {
    if (!model) return;
    cancelAnimationFrame(frameId);
    for (const tab of tabs) {
      const on = tab.dataset.view === view;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
    }
    panel.setAttribute('aria-labelledby', `retire-tab-${view}`);
    hideButton.hidden = view !== 'outcomes';
    hideButton.setAttribute('aria-pressed', String(hideDead));
    for (const b of dollarButtons)
      b.setAttribute('aria-pressed', String((b.dataset.real === 'true') === (mode === 'real')));
    plot.setAttribute(
      'aria-label',
      view === 'outcomes'
        ? 'Chart of the chance of each outcome by age. Left and right arrow keys read each age. The same figures are in the data table below.'
        : 'Chart of the portfolio balance in every historical cycle. Up and down arrow keys choose the start year, left and right the age. The same cycles are in the data table below.',
    );
    note.textContent =
      view === 'outcomes'
        ? `Each age shows the chance of each outcome, from ${model.cycles.length} historical cycles and the life table. "Start" is your savings at retirement.`
        : `One line per historical cycle (${model.cycles.length} of them), in ${dollarsText(mode)}. Life expectancy is not part of this view.`;

    const opts = { ...size(), mode, hideDead, dark: dark.matches && !printing };
    if (view === 'outcomes') {
      const ages = model.points.map((p) => p.age);
      const target = model.points.map((p) => shares(p, mode, hideDead));
      const from = animate && shown && !still.matches ? resample(shown, ages) : null;
      if (from) tween(opts, ages, from, target);
      else {
        shown = { ages, values: target };
        paint({ ...opts, values: target });
      }
    } else {
      shown = null;
      paint(opts);
    }
    if (active) mark(false);
    if (details.open) renderTable();
  }

  // The old shares at the new ages, so a change of plan can slide into place.
  function resample({ ages, values }, to) {
    return to.map(
      (age) => values[Math.min(values.length - 1, Math.max(0, Math.round(age - ages[0])))],
    );
  }

  function tween(opts, ages, from, target) {
    let began = null;
    const step = (now) => {
      began ??= now;
      const t = Math.min(1, (now - began) / ANIMATE_MS);
      const ease = 1 - (1 - t) ** 3;
      const values = target.map((v, i) =>
        Object.fromEntries(
          BANDS.map(({ key }) => [key, from[i][key] * (1 - ease) + v[key] * ease]),
        ),
      );
      shown = { ages, values };
      paint({ ...opts, values });
      if (t < 1) frameId = requestAnimationFrame(step);
    };
    // The first frame at once, so the axes and labels never lag the controls.
    shown = { ages, values: from };
    paint({ ...opts, values: from });
    frameId = requestAnimationFrame(step);
  }

  function renderTable() {
    if (!details.open || !model) return;
    const data = tableData(model, { view, mode, hideDead });
    const row = (cells, tag) =>
      el(
        'tr',
        {},
        ...cells.map((c, i) =>
          el(
            i === 0 && tag === 'td' ? 'th' : tag,
            tag === 'th' ? { scope: 'col', textContent: c } : { textContent: c },
          ),
        ),
      );
    const body = el('tbody', {}, ...data.rows.map((r) => row(r, 'td')));
    for (const th of body.querySelectorAll('th')) th.scope = 'row';
    table.replaceChildren(
      el(
        'table',
        {},
        el('caption', { textContent: data.caption }),
        el('thead', {}, row(data.columns, 'th')),
        body,
      ),
    );
  }

  // Draws the crosshair and tooltip for `active`.
  function mark(announce) {
    const last = model.points.length - 1;
    active.age = Math.min(last, active.age);
    active.cycle = Math.min(model.cycles.length - 1, active.cycle);
    const point = model.points[active.age];
    const px = drawn.x[active.age];
    let sentence;
    if (view === 'outcomes') sentence = pointSentence(point, mode, hideDead);
    else {
      const cycle = model.cycles[active.cycle];
      canvas.querySelector('[data-focus]').setAttribute('d', drawn.paths[active.cycle]);
      sentence = `${cycleSentence(cycle, model, mode)}. At age ${point.age}: ${money(cycle[mode][active.age])}`;
    }
    cross.style.left = `${px}px`;
    cross.style.top = `${drawn.box.top}px`;
    cross.style.height = `${drawn.box.bottom - drawn.box.top}px`;
    cross.hidden = false;
    tip.textContent = sentence;
    // On the side of the crosshair with more room.
    const width = size().width;
    const flip = px > width / 2;
    tip.style.left = flip ? '' : `${px + 8}px`;
    tip.style.right = flip ? `${width - px + 8}px` : '';
    tip.hidden = false;
    if (announce) live.textContent = sentence;
  }

  function clear() {
    active = null;
    cross.hidden = true;
    tip.hidden = true;
    canvas.querySelector('[data-focus]')?.setAttribute('d', '');
  }

  function pointAt(e) {
    if (!drawn) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    let age = 0;
    drawn.x.forEach((px, i) => {
      if (Math.abs(px - x) < Math.abs(drawn.x[age] - x)) age = i;
    });
    let cycle = active?.cycle ?? 0;
    if (view === 'histories') {
      const gap = (c) => Math.abs(drawn.y(c[mode][age]) - y);
      cycle = 0;
      model.cycles.forEach((c, i) => {
        if (gap(c) < gap(model.cycles[cycle])) cycle = i;
      });
    }
    active = { age, cycle };
    mark(false);
  }

  plot.addEventListener('pointerdown', pointAt);
  plot.addEventListener('pointermove', pointAt);
  // A finger lifting also "leaves"; a tapped reading stays until tapped away.
  plot.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse') clear();
  });
  document.addEventListener('pointerdown', (e) => {
    if (active && !plot.contains(e.target)) clear();
  });
  plot.addEventListener('blur', clear);
  plot.addEventListener('keydown', (e) => {
    if (!model) return;
    if (e.key === 'Escape') return clear();
    const lastAge = model.points.length - 1;
    const lastCycle = model.cycles.length - 1;
    const histories = view === 'histories';
    const now = active ?? { age: null, cycle: 0 };
    const age = (a) => ({ ...now, age: Math.min(lastAge, Math.max(0, a)) });
    const cycle = (c) => ({
      age: now.age ?? lastAge,
      cycle: Math.min(lastCycle, Math.max(0, c)),
    });
    const moves = {
      ArrowRight: () => age(now.age === null ? 0 : now.age + 1),
      ArrowLeft: () => age(now.age === null ? lastAge : now.age - 1),
      Home: () => (histories ? cycle(0) : age(0)),
      End: () => (histories ? cycle(lastCycle) : age(lastAge)),
      ...(histories && {
        ArrowDown: () => cycle(active ? now.cycle + 1 : 0),
        ArrowUp: () => cycle(active ? now.cycle - 1 : lastCycle),
      }),
    };
    if (!moves[e.key]) return;
    e.preventDefault();
    active = moves[e.key]();
    mark(true);
  });

  function show(next) {
    if (view === next) return;
    view = next;
    clear();
    render();
    report();
  }

  let width = 0;
  new ResizeObserver(() => {
    if (!root.hidden && size().width !== width) {
      width = size().width;
      render();
    }
  }).observe(canvas);
  dark.addEventListener('change', () => render());
  // Paper gets the light drawing, at a size that fits the page.
  for (const [event, on] of [
    ['beforeprint', true],
    ['afterprint', false],
  ])
    addEventListener(event, () => {
      printing = on;
      clear();
      render();
    });

  return {
    update(next, { real, title, details: inputs }) {
      const first = !model;
      model = next;
      mode = real ? 'real' : 'nominal';
      info = { title, details: inputs };
      root.hidden = false;
      width = size().width;
      render({ animate: !first });
    },
    hide() {
      cancelAnimationFrame(frameId);
      clear();
      model = null;
      shown = null;
      root.hidden = true;
    },
  };
}
