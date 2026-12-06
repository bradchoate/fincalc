// Historical-returns engine for the retirement calculator. Pure functions, no
// DOM. Percentages are whole numbers (4 means 4%).
//
// It replays the retirement through every historical cycle: a cycle starts in
// each year of the data (1871, 1872, ...) and runs for as many years as the
// retirement lasts, so only starts with enough history left are used. The
// market history is the object in site/data/shiller.json (see
// scripts/update-shiller.mjs), passed in as `data`.
//
// Inputs: balance (starting portfolio), spending (yearly spending after tax, in
// today's dollars), retireAge, endAge, stocks / bonds / cash (allocation, whole
// percentages that add up to 100), taxRate, fee (yearly % of the portfolio),
// extras, flex.
//
// Each year of a cycle:
// 1. The year's withdrawal comes out first, as in the published 4%-rule
//    studies. Spending has grown with the cycle's actual inflation so far, and
//    taxes gross it up: need / (1 - taxRate).
// 2. What is left is rebalanced to the target allocation and grows by that
//    year's returns.
// 3. The fee is taken from the grown balance.
// A balance that falls below zero has failed, and stays at zero.
//
// extras: [{ amount, fromAge, toAge, inflationAdjusted = true }]. A positive
// amount is income (it lowers what is withdrawn, and is not taxed), a negative
// amount is an expense. The item applies at ages fromAge up to, not including,
// toAge. Amounts are in today's dollars unless inflationAdjusted is false, in
// which case they stay the same nominal figure every year.
//
// flex: { threshold, cut } (whole percentages). When the real balance at the
// start of a year is below `threshold`% of the starting balance, spending (not
// the extras) is cut by `cut`%; it goes back to normal once the balance is
// above the threshold again.
//
// Failure is a balance below zero. The result also holds, for every year of
// retirement, how the cycles' balances spread over the buckets in BUCKETS.

export const BUCKETS = ['broke', 'under1', 'under2', 'under5', 'over5'];

const pct = (n) => n / 100;

function checked(inputs) {
  const v = { extras: [], flex: null, taxRate: 0, fee: 0, ...inputs };
  for (const k of ['balance', 'spending', 'retireAge', 'endAge', 'stocks', 'bonds', 'cash'])
    if (!Number.isFinite(v[k])) throw new RangeError(`${k} must be a number`);
  if (!(v.balance > 0)) throw new RangeError('balance must be above zero');
  if (!(v.endAge > v.retireAge)) throw new RangeError('endAge must be after retireAge');
  if (Math.abs(v.stocks + v.bonds + v.cash - 100) > 0.01)
    throw new RangeError('stocks, bonds and cash must add up to 100');
  if (!(v.taxRate >= 0 && v.taxRate < 100)) throw new RangeError('taxRate must be 0 to under 100');
  return v;
}

function bucketOf(balance, start) {
  if (balance < 0) return 0;
  if (balance === 0) return 0;
  const x = balance / start;
  return x < 1 ? 1 : x < 2 ? 2 : x < 5 ? 3 : 4;
}

// Runs one cycle. `visit(t, row)` is called for each year when given; the
// result is { failed, failedYear (index of the year, or -1) }.
function runCycle(v, data, startIndex, years, balances, visit) {
  const ws = pct(v.stocks);
  const wb = pct(v.bonds);
  const wc = pct(v.cash);
  const fee = pct(v.fee);
  const gross = 1 / (1 - pct(v.taxRate));
  const flex = v.flex;
  let balance = v.balance;
  let cumulative = 1;
  let cut = false;
  let failedYear = -1;
  for (let t = 0; t < years; t++) {
    const i = startIndex + t;
    const age = v.retireAge + t;
    if (failedYear < 0) {
      // Real balance at the start of the year, against the starting balance.
      if (flex) cut = (balance / cumulative) * 100 < flex.threshold * v.balance;
      const lifestyle = v.spending * (flex && cut ? 1 - pct(flex.cut) : 1) * cumulative;
      let need = lifestyle;
      let income = 0;
      let expense = 0;
      for (const x of v.extras)
        if (age >= x.fromAge && age < x.toAge) {
          const amount = x.amount * (x.inflationAdjusted === false ? 1 : cumulative);
          need -= amount;
          if (amount > 0) income += amount;
          else expense -= amount;
        }
      // Income beyond the spending is saved, untaxed.
      const withdrawal = need > 0 ? need * gross : need;
      balance -= withdrawal;
      let feePaid = 0;
      if (balance < 0) {
        balance = 0;
        failedYear = t;
      } else {
        balance *= ws * (1 + data.stocks[i]) + wb * (1 + data.bonds[i]) + wc * (1 + data.cash[i]);
        feePaid = balance * fee;
        balance -= feePaid;
      }
      cumulative *= 1 + data.inflation[i];
      if (visit)
        visit(t, {
          age,
          balance,
          cumulative,
          withdrawal,
          spending: need,
          lifestyle,
          income,
          expense,
          tax: need > 0 ? withdrawal - need : 0,
          fee: feePaid,
          cut,
          i,
        });
    } else if (visit) {
      cumulative *= 1 + data.inflation[i];
      const none = { balance: 0, withdrawal: 0, spending: 0, lifestyle: 0, income: 0 };
      visit(t, { age, cumulative, ...none, expense: 0, tax: 0, fee: 0, cut: false, i });
    }
    if (balances) {
      balances.nominal[t] = failedYear >= 0 && t >= failedYear ? -1 : balance;
      balances.real[t] = failedYear >= 0 && t >= failedYear ? -1 : balance / cumulative;
    }
  }
  return { failed: failedYear >= 0, failedYear };
}

// Replays the retirement through every cycle.
//
// Returns { cycles (count), succeeded, successRate (0 to 1), years: [{ age,
// nominal, real }] } where nominal and real hold, for each bucket in BUCKETS,
// the number of cycles in it that year (the counts add up to `cycles`), plus
// results per cycle when `perCycle` is true: [{ startYear, failed,
// failedAge, rows: [{ year, age, stocks, bonds, cash, inflation, spending,
// withdrawal, lifestyle, income, expense, tax, fee, balance, realBalance }] }].
// `lifestyle` is the year's spending before extras, `spending` what is still
// needed after them, and all money in a row is nominal except realBalance.
export function simulate(inputs, data, { perCycle = false } = {}) {
  const v = checked(inputs);
  const years = v.endAge - v.retireAge;
  const available = data.stocks.length;
  const count = available - years + 1;
  if (count < 1) throw new RangeError('the retirement is longer than the market history');
  const empty = () => Object.fromEntries(BUCKETS.map((b) => [b, 0]));
  const byYear = Array.from({ length: years }, (_, t) => ({
    age: v.retireAge + t,
    nominal: empty(),
    real: empty(),
  }));
  const balances = { nominal: new Array(years), real: new Array(years) };
  const cycles = [];
  let succeeded = 0;
  for (let s = 0; s < count; s++) {
    const rows = perCycle ? [] : null;
    const visit = perCycle
      ? (t, r) =>
          rows.push({
            year: data.firstYear + r.i,
            age: r.age,
            stocks: data.stocks[r.i],
            bonds: data.bonds[r.i],
            cash: data.cash[r.i],
            inflation: data.inflation[r.i],
            spending: r.spending,
            withdrawal: r.withdrawal,
            lifestyle: r.lifestyle,
            income: r.income,
            expense: r.expense,
            tax: r.tax,
            fee: r.fee,
            balance: r.balance,
            realBalance: r.balance / r.cumulative,
          })
      : null;
    const { failed, failedYear } = runCycle(v, data, s, years, balances, visit);
    if (!failed) succeeded++;
    for (let t = 0; t < years; t++) {
      const n = balances.nominal[t];
      const r = balances.real[t];
      byYear[t].nominal[BUCKETS[n < 0 ? 0 : bucketOf(n, v.balance)]]++;
      byYear[t].real[BUCKETS[r < 0 ? 0 : bucketOf(r, v.balance)]]++;
    }
    if (perCycle)
      cycles.push({
        startYear: data.firstYear + s,
        failed,
        failedAge: failed ? v.retireAge + failedYear : null,
        rows,
      });
  }
  const out = { cycles: count, succeeded, successRate: succeeded / count, years: byYear };
  if (perCycle) out.perCycle = cycles;
  return out;
}
