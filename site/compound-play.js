// The growth chart's Play animation: which years deserve a milestone pop, and where the animated
// balance sits part-way between two years. Pure (rows in, data out). rows: [{ year, contributions,
// totalContributed, totalInterest, balance }].

const ROUND = [1e5, 1e6, 1e7, 1e8, 1e9];
export const PLAY_MS = 4500;

const label = (n) => (n >= 1e9 ? `${n / 1e9}B` : n >= 1e6 ? `${n / 1e6}M` : `${n / 1e3}K`);

// Milestones in year order: the balance first doubling the starting balance (only when there is one),
// first reaching $100K, $1M and so on, and the year interest earned passes everything put in.
// Returns [{ year, kind, text }]; fmt is unused for the text so the list reads the same in any basis.
export function milestones(rows) {
  if (!rows.length) return [];
  const start = rows[0].totalContributed - rows[0].contributions;
  const first = (test) => rows.find(test)?.year ?? null;
  const out = [];
  if (start > 0) {
    const y = first((r) => r.balance >= start * 2);
    if (y !== null) out.push({ year: y, kind: 'double', text: '2\u00d7 your starting balance' });
  }
  for (const n of ROUND) {
    if (start >= n) continue;
    const y = first((r) => r.balance >= n);
    if (y !== null) out.push({ year: y, kind: 'round', text: `Balance passes $${label(n)}` });
  }
  const hit = rows.find((r) => r.totalInterest > r.totalContributed);
  if (hit)
    out.push({ year: hit.year, kind: 'cross', text: 'Interest earned passes what you put in' });
  return out.sort((a, b) => a.year - b.year);
}

// Balance at a fractional year (0 = today), straight between the year-end balances.
export function balanceAt(rows, pos) {
  const start = rows[0].totalContributed - rows[0].contributions;
  const pts = [start, ...rows.map((r) => r.balance)];
  const last = rows[rows.length - 1].year;
  const p = Math.max(0, Math.min(last, pos));
  const i = Math.min(Math.floor(p), pts.length - 2);
  return pts[i] + (pts[i + 1] - pts[i]) * (p - i);
}
