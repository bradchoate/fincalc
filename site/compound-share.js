// "Share my plan" for the compound interest calculator: the link, the card's wording and the card
// itself as an SVG. Pure (data in, strings out) so it runs under node; compound-app.js owns the
// buttons, the clipboard and turning the SVG into a PNG.
import { crossoverYear } from './compound-chart.js';
import {
  encodeCompound,
  inTodaysDollars,
  monthsText,
  simulateCompound,
  termMonths,
} from './compound.js';

export const CARD_W = 1200;
export const CARD_H = 630;

const escape = (s) =>
  String(s).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
  );

// The inputs a shared plan runs on. Without the opt-in the starting balance is $0, so neither the
// link nor the card carries it; an absent value would make the page fill in its default instead.
export function shareValues(v, includeStart) {
  return includeStart ? { ...v } : { ...v, start: 0 };
}

// The page address with the shared inputs after the #, with no fragment of the sharer's own.
export function shareLink(v, includeStart, pageUrl) {
  const text = encodeCompound(shareValues(v, includeStart));
  return `${String(pageUrl).split('#')[0]}${text ? `#${text}` : ''}`;
}

// 1.2M, 850K, 9,400: short enough to read at thumbnail size.
export function compactMoney(n) {
  const x = Math.round(Math.abs(n));
  const sign = n < 0 ? '−' : '';
  const trim = (s) => s.replace(/\.0$/, '');
  if (x >= 1e9) return `${sign}$${trim((x / 1e9).toFixed(1))}B`;
  if (x >= 1e6) return `${sign}$${trim((x / 1e6).toFixed(1))}M`;
  if (x >= 1e4) return `${sign}$${Math.round(x / 1e3)}K`;
  return `${sign}$${x.toLocaleString('en-US')}`;
}

// What the card says, from the same run the page shows (today's dollars when the page is).
export function shareCard(v, includeStart) {
  const sv = shareValues(v, includeStart);
  const nominal = simulateCompound(sv);
  const today = sv.basis === 'today';
  const r = today ? inTodaysDollars(nominal, sv.inflation) : nominal;
  const cross = crossoverYear(r.years);
  const span = monthsText(termMonths(sv));
  return {
    rows: r.years,
    balance: compactMoney(r.futureValue),
    title: `My plan: ${compactMoney(r.futureValue)} in ${span}`,
    when: `in ${span}${today ? " (today's dollars)" : ''}`,
    crossover: cross === null ? '' : `Interest passes what I put in by year ${cross}`,
    note: includeStart ? '' : "Starting savings aren't included",
  };
}

// The card: headline balance and term, a growth line, the crossover year and, when the starting
// balance is left out, a note saying so.
export function cardSvg(v, includeStart) {
  const c = shareCard(v, includeStart);
  const rows = c.rows;
  const last = rows[rows.length - 1];
  const x0 = 80;
  const x1 = CARD_W - 80;
  const y0 = CARD_H - 120;
  const y1 = 330;
  const max = Math.max(...rows.map((r) => r.balance), 1);
  const sx = (year) => x0 + (year / last.year) * (x1 - x0);
  const sy = (n) => y0 - (Math.max(n, 0) / max) * (y0 - y1);
  const f = (n) => n.toFixed(1);
  const pts = (get) =>
    [{ year: 0, ...get(null) }, ...rows.map((r) => ({ year: r.year, ...get(r) }))]
      .map((p) => `${f(sx(p.year))},${f(sy(p.y))}`)
      .join(' ');
  const first = rows[0];
  const startPut = first.totalContributed - first.contributions;
  const balance = pts((r) => ({ y: r ? Math.max(r.balance, r.totalContributed) : startPut }));
  const put = pts((r) => ({ y: r ? r.totalContributed : startPut }));
  const cross = crossoverYear(rows);
  const dot =
    cross === null
      ? ''
      : `<circle cx="${f(sx(cross))}" cy="${f(sy(rows.find((r) => r.year === cross).balance))}" r="9" fill="#f5b942"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CARD_W} ${CARD_H}" width="${CARD_W}" height="${CARD_H}" font-family="-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif">
<title>${escape(c.title)}</title>
<rect width="${CARD_W}" height="${CARD_H}" fill="#12151c"/>
<text x="80" y="110" font-size="34" fill="#9aa4b5">Compound interest calculator</text>
<text x="80" y="240" font-size="130" font-weight="700" fill="#ffffff">${escape(c.balance)}</text>
<text x="80" y="292" font-size="42" fill="#d6dbe5">${escape(c.when)}</text>
<polygon points="${balance} ${f(x1)},${f(y0)} ${f(x0)},${f(y0)}" fill="#3b82f6" fill-opacity="0.25"/>
<polyline points="${put}" fill="none" stroke="#9aa4b5" stroke-width="4"/>
<polyline points="${balance}" fill="none" stroke="#60a5fa" stroke-width="8" stroke-linejoin="round"/>
${dot}
<text x="80" y="${CARD_H - 62}" font-size="30" fill="#f5b942">${escape(c.crossover)}</text>
<text x="80" y="${CARD_H - 24}" font-size="24" fill="#9aa4b5">${escape(c.note)}</text>
<text x="${CARD_W - 80}" y="${CARD_H - 24}" font-size="24" fill="#9aa4b5" text-anchor="end">rightdesign.github.io/fincalc</text>
</svg>`;
}
