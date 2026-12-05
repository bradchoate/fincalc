import assert from 'node:assert/strict';
import { test } from 'node:test';
import { breakeven, compareLoanVsSale, saleToRaise } from '../site/loanvssale.js';

const close = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) <= eps, `${a} !~ ${b}`);

const base = (over = {}) => ({
  cashNeeded: 100000,
  positionValue: 500000,
  costBasis: 100000,
  stockReturn: 7,
  capitalGainsTaxRate: 20,
  loanRate: 6,
  maxLtv: 50,
  horizon: 5,
  repayment: 'interest-only',
  ...over,
});

test('the sale is grossed up so the cash is netted after tax on the gain portion', () => {
  // 80% of each dollar sold is gain, taxed at 20%: 16% of the sale goes to tax.
  const s = saleToRaise(base());
  close(s.grossSale, 100000 / 0.84);
  close(s.tax, s.grossSale - 100000);
  close(s.remaining, 500000 - s.grossSale);
  assert.equal(s.shortfall, 0);
});

test('a position at a loss owes no tax and earns no credit', () => {
  const s = saleToRaise(base({ costBasis: 800000 }));
  close(s.grossSale, 100000);
  assert.equal(s.tax, 0);
});

test('a position too small to net the cash reports the shortfall', () => {
  const r = compareLoanVsSale(base({ cashNeeded: 450000, maxLtv: 95 }));
  // All 500,000 sold nets 500,000 less 20% of the 400,000 gain.
  close(r.sale.grossSale, 500000);
  close(r.sale.shortfall, 30000);
  assert.equal(r.sale.remaining, 0);
  assert.equal(r.better, null);
  assert.equal(r.difference, null);
});

test('a loan above the loan-to-value limit is flagged and not compared', () => {
  const r = compareLoanVsSale(base({ cashNeeded: 300000 }));
  assert.equal(r.loan.withinLtv, false);
  assert.equal(r.loan.maxLoan, 250000);
  assert.equal(r.better, null);
  assert.equal(r.differencePct, null);
  assert.deepEqual(breakeven(base({ cashNeeded: 300000 })), []);
  assert.equal(compareLoanVsSale(base({ cashNeeded: 250000 })).loan.withinLtv, true);
});

test('year 0 differs by exactly the tax the sale pays', () => {
  const r = compareLoanVsSale(base());
  const [first] = r.rows;
  close(first.loanNetWorth, 400000);
  close(first.loanNetWorth - first.saleNetWorth, r.sale.tax);
  assert.equal(r.rows.length, 6);
});

test('interest-only: the balance stays level and the sale path invests the interest', () => {
  const r = compareLoanVsSale(base({ stockReturn: 0 }));
  const last = r.rows.at(-1);
  close(last.loanBalance, 100000);
  close(last.paymentsToDate, 30000);
  close(last.loanNetWorth, 400000);
  close(last.saleNetWorth, r.sale.remaining + 30000);
  close(r.difference, last.loanNetWorth - last.saleNetWorth);
  close(r.differencePct, (r.difference / last.saleNetWorth) * 100);
  assert.equal(r.better, 'sell');
});

test('shares and invested payments compound at the annual return', () => {
  const r = compareLoanVsSale(base({ horizon: 1, stockReturn: 12 }));
  const j = 1.12 ** (1 / 12) - 1;
  // Twelve month-end payments of 500, each growing to the end of the year.
  let invested = 0;
  for (let m = 0; m < 12; m++) invested = invested * (1 + j) + 500;
  close(r.rows[1].loanNetWorth, 500000 * 1.12 - 100000);
  close(r.rows[1].saleNetWorth, r.sale.remaining * 1.12 + invested);
});

test('amortizing pays the loan off by the horizon', () => {
  const r = compareLoanVsSale(base({ repayment: 'amortizing', stockReturn: 0 }));
  const last = r.rows.at(-1);
  close(last.loanBalance, 0);
  close(last.loanNetWorth, 500000);
  // 60 payments of 1,933.28 on 100,000 at 6%.
  close(last.paymentsToDate, 1933.28 * 60, 0.5);
  close(last.saleNetWorth, r.sale.remaining + last.paymentsToDate);
});

test('a strong return favors borrowing', () => {
  const r = compareLoanVsSale(base({ stockReturn: 10 }));
  assert.equal(r.better, 'loan');
  assert.ok(r.difference > 0);
});

test('borrowing nothing is even, with no flip point', () => {
  const v = base({ cashNeeded: 0 });
  assert.equal(compareLoanVsSale(v).better, 'even');
  for (const line of breakeven(v)) {
    assert.equal(line.flip, null);
    assert.match(line.text, /even/);
  }
});

test('each breakeven is where the verdict flips', () => {
  for (const repayment of ['interest-only', 'amortizing']) {
    const v = base({ repayment });
    const lines = breakeven(v);
    assert.deepEqual(
      lines.map((l) => l.id),
      ['stockReturn', 'loanRate'],
    );
    for (const { id, flip } of lines) {
      assert.notEqual(flip, null, `${repayment} ${id}`);
      const at = (x) => compareLoanVsSale({ ...v, [id]: x });
      close(at(flip).difference, 0, 1);
      assert.notEqual(at(flip - 0.5).better, at(flip + 0.5).better);
    }
  }
});

test('the breakeven note says which side wins which way', () => {
  const [stock, rate] = breakeven(base());
  assert.match(stock.text, /borrowing wins if it is above [\d.]+%; selling wins if it is below/);
  assert.match(rate.text, /borrowing wins if it is below [\d.]+%; selling wins if it is above/);
  assert.match(stock.text, /you entered 7%/);
});

test('a driver that never flips the verdict says so', () => {
  // With a 90% tax on an all-gain position, borrowing wins at any loan rate searched.
  const rate = breakeven(base({ costBasis: 0, capitalGainsTaxRate: 90, cashNeeded: 40000 }))[1];
  assert.equal(rate.flip, null);
  assert.match(rate.text, /borrowing wins across 0% to 30%/);
});

test('a no-flip sentence describes the searched range, even when the entry is outside it', () => {
  const a = breakeven(
    base({
      positionValue: 500000,
      costBasis: 0,
      cashNeeded: 100000,
      capitalGainsTaxRate: 37,
      stockReturn: 7,
      loanRate: 80,
      maxLtv: 50,
      horizon: 1,
      repayment: 'interest-only',
    }),
  );
  assert.match(a[1].text, /borrowing wins across 0% to 30%/);
  const b = breakeven(
    base({
      positionValue: 500000,
      costBasis: 100000,
      cashNeeded: 100000,
      capitalGainsTaxRate: 20,
      stockReturn: 60,
      loanRate: 55,
      maxLtv: 50,
      horizon: 5,
      repayment: 'interest-only',
    }),
  );
  assert.match(b[0].text, /selling wins across -20% to 40%/);
});
