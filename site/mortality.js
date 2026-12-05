// Mortality for the retirement calculator: how likely you are to be alive each
// year, combined with the engine's balances (retire.js) so every year splits
// into dead, broke, or alive with money. Pure functions, no DOM.
//
// `data` is the object in site/data/mortality.json (see
// scripts/update-mortality.mjs). Sex is 'M' or 'F'; health is the value of one
// of TABLES. These are period tables: today's death rates, with no allowance
// for future improvement.

export const TABLES = [
  { value: 'average', label: 'Average American' },
  { value: 'healthier', label: 'Healthier than average' },
  { value: 'lessHealthy', label: 'Less healthy than average' },
];

function tableFor(data, health, sex, age) {
  const t = data.tables[health]?.[sex];
  if (!t) throw new RangeError(`no mortality table for ${health} / ${sex}`);
  if (!(Number.isInteger(age) && age >= t.firstAge && age < t.firstAge + t.q.length))
    throw new RangeError(`the table has no age ${age}`);
  return t;
}

// P(alive k years on, given alive at `age`) for k = 0 to `years`. Nobody
// outlives the table.
export function survival(data, { sex, health, age, years }) {
  const t = tableFor(data, health, sex, age);
  const out = [1];
  for (let k = 0; k < years; k++) out.push(out[k] * (1 - (t.q[age - t.firstAge + k] ?? 1)));
  return out;
}

// Survival from `age` until nobody is left.
function wholeLife(data, health, sex, age) {
  const t = tableFor(data, health, sex, age);
  return survival(data, { sex, health, age, years: t.firstAge + t.q.length - age });
}

// Years of life left at `age`, taking deaths as falling mid-year.
export function lifeExpectancy(data, health, sex, age) {
  return wholeLife(data, health, sex, age).reduce((sum, p) => sum + p, 0) - 0.5;
}

// Of those alive at `age`: the ages by which half and 90% have died.
export function ageAtDeath(data, { sex, health, age }) {
  const alive = wholeLife(data, health, sex, age);
  const by = (died) => {
    const left = 1 - died;
    const k = alive.findIndex((p) => p <= left);
    return age + k - 1 + (alive[k - 1] - left) / (alive[k - 1] - alive[k]);
  };
  return { median: by(0.5), p90: by(0.9) };
}

// Weights the engine's result by the chance of being alive. `result` is
// simulate(inputs, market, { perCycle: true }).
//
// Returns {
//   years: [{ age, nominal, real }], where nominal and real hold the chance of
//     each outcome at the end of that year of age: dead, plus alive and in each
//     of the engine's buckets (broke, under1, under2, under5, over5). The six
//     add up to 1.
//   lifetimeRuin: chance of running out of money while still alive, before the
//     plan's end age.
//   deathAge: { median, p90 } for someone alive at retirement.
// }
export function combine(result, data, { sex, health }) {
  if (!result.perCycle) throw new RangeError('simulate with { perCycle: true }');
  const age = result.years[0].age;
  const alive = survival(data, { sex, health, age, years: result.years.length });
  const weigh = (counts, p) => ({
    dead: 1 - p,
    ...Object.fromEntries(
      Object.entries(counts).map(([bucket, n]) => [bucket, (p * n) / result.cycles]),
    ),
  });
  const years = result.years.map((y, t) => ({
    age: y.age,
    nominal: weigh(y.nominal, alive[t + 1]),
    real: weigh(y.real, alive[t + 1]),
  }));
  // The money runs out when a year's withdrawal cannot be paid, at the start of
  // that year, so what counts is being alive then.
  let ruin = 0;
  for (const c of result.perCycle) if (c.failedAge !== null) ruin += alive[c.failedAge - age];
  return {
    years,
    lifetimeRuin: ruin / result.cycles,
    deathAge: ageAtDeath(data, { sex, health, age }),
  };
}
