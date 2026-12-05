// Rebuilds site/data/mortality.json, the death rates the retirement calculator
// uses, from two public sources:
//   - Average American: the Social Security Administration's period life table,
//     https://www.ssa.gov/oact/STATS/table4c6.html
//   - Healthier and less healthy: Society of Actuaries tables from
//     https://mort.soa.org (the ids are in SOA below).
//
// Run it once a year, after the Trustees Report:
//   1. Open the SSA page in a browser and save it as HTML (ssa.gov refuses
//      scripted downloads), e.g. table4c6.html.
//   2. node scripts/update-mortality.mjs table4c6.html
// The SOA tables are fetched by the script.
import { readFileSync, writeFileSync } from 'node:fs';

const SSA = 'https://www.ssa.gov/oact/STATS/table4c6.html';
const soaUrl = (id) => `https://mort.soa.org/data/t${id}.xml`;
const file = new URL('../site/data/mortality.json', import.meta.url);

// Healthier: Pri-2012 private pension plan members in the top quarter by benefit
// amount, employee rates below RETIREE_FROM and retiree rates from it on.
// Less healthy: the 2015 Valuation Basic Table for smokers at 150% relative
// risk (its ultimate rates, by attained age).
export const SOA = {
  healthier: { M: { employee: 3544, retiree: 3546 }, F: { employee: 3543, retiree: 3545 } },
  lessHealthy: { M: 3260, F: 3232 },
};
export const RETIREE_FROM = 65;

// The SSA page's table: exact age, then q, lives and life expectancy for men,
// then the same three for women.
export function parseSsa(html) {
  const title = /Period Life Table, \d{4}[^<]*/.exec(html)?.[0].trim();
  const blank = () => ({ firstAge: 0, q: [], e: [] });
  const M = blank();
  const F = blank();
  for (const [, row] of html.matchAll(/<tr[^>]*>(.*?)<\/tr>/gs)) {
    const c = [...row.matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map((m) => m[1].replace(/[\s,]/g, ''));
    if (c.length !== 7 || Number(c[0]) !== M.q.length) continue;
    M.q.push(Number(c[1]));
    M.e.push(Number(c[3]));
    F.q.push(Number(c[4]));
    F.e.push(Number(c[6]));
  }
  if (!title || !M.q.length) throw new Error('this is not the SSA period life table page');
  return { title, M, F };
}

// Rates by age from an SOA XTbML file. Where a file has select and ultimate
// tables, the ultimate one is last.
export function parseXtbml(xml) {
  const name = /<TableName>([^<]*)</.exec(xml)?.[1].trim();
  const last = xml.split('<Table>').at(-1);
  const rows = [...last.matchAll(/<Y t="(\d+)">([^<]+)<\/Y>/g)].map((m) => [+m[1], +m[2]]);
  if (!name || !rows.length) throw new Error('this is not an SOA table file');
  rows.forEach(([age, q], i) => {
    if (age !== rows[0][0] + i || !(q >= 0 && q <= 1))
      throw new Error(`${name}: bad rate at age ${age}`);
  });
  return { name, firstAge: rows[0][0], q: rows.map(([, q]) => q) };
}

// `young` below age `at`, `old` from it on.
export function splice(young, old, at) {
  return {
    firstAge: young.firstAge,
    q: [...young.q.slice(0, at - young.firstAge), ...old.q.slice(at - old.firstAge)],
  };
}

// One table per line, so a refresh diffs readably.
export function formatDataset({ ssa, healthier, lessHealthy }, updated) {
  const rates = ({ firstAge, q }) => JSON.stringify({ firstAge, q });
  const pair = (name, t) =>
    `    "${name}": {\n      "M": ${rates(t.M)},\n      "F": ${rates(t.F)}\n    }`;
  const sources = {
    average: `${ssa.title} (${SSA})`,
    healthier: `SOA Pri-2012 top quartile, employee below ${RETIREE_FROM} and retiree from ${RETIREE_FROM} (mort.soa.org tables ${Object.values(SOA.healthier).flatMap(Object.values).join(', ')})`,
    lessHealthy: `SOA 2015 Valuation Basic Table, smoker at 150% relative risk, ultimate (mort.soa.org tables ${Object.values(SOA.lessHealthy).join(', ')})`,
  };
  return `{
  "updated": ${JSON.stringify(updated)},
  "note": "q is the chance of dying within the year, by age from firstAge. published is SSA's life expectancy by age from 0.",
  "sources": ${JSON.stringify(sources)},
  "published": {
    "M": ${JSON.stringify(ssa.M.e)},
    "F": ${JSON.stringify(ssa.F.e)}
  },
  "tables": {
${[pair('average', ssa), pair('healthier', healthier), pair('lessHealthy', lessHealthy)].join(',\n')}
  }
}
`;
}

async function soa(id) {
  const res = await fetch(soaUrl(id));
  if (!res.ok) throw new Error(`mort.soa.org answered ${res.status} for table ${id}`);
  return parseXtbml(await res.text());
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const path = process.argv[2];
  if (!path) throw new Error('usage: node scripts/update-mortality.mjs <table4c6.html>');
  const ssa = parseSsa(readFileSync(path, 'utf8'));
  const healthier = {};
  const lessHealthy = {};
  for (const sex of ['M', 'F']) {
    const { employee, retiree } = SOA.healthier[sex];
    healthier[sex] = splice(await soa(employee), await soa(retiree), RETIREE_FROM);
    lessHealthy[sex] = await soa(SOA.lessHealthy[sex]);
  }
  const updated = new Date().toISOString().slice(0, 10);
  writeFileSync(file, formatDataset({ ssa, healthier, lessHealthy }, updated));
  console.log(`mortality.json: ${ssa.title}`);
}
