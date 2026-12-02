import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compoundDefaults, decodeCompound, simulateCompound } from '../site/compound.js';
import {
  CARD_H,
  CARD_W,
  cardSvg,
  compactMoney,
  shareCard,
  shareLink,
  shareValues,
} from '../site/compound-share.js';

const page = 'https://rightdesign.github.io/fincalc/compound.html';
const plan = {
  ...compoundDefaults(),
  start: 25000,
  monthly: 600,
  rate: 6,
  years: 25,
  contributeYears: 25,
};

test('a shared link reopens the calculator with the same inputs', () => {
  const back = decodeCompound(new URL(shareLink(plan, true, `${page}#old=1`)).hash);
  assert.deepEqual(back, plan);
});

test('the starting balance is left out of the link unless the user opts in', () => {
  const link = shareLink(plan, false, page);
  assert.match(link, /start=0/);
  assert.doesNotMatch(link, /25000/);
  assert.equal(decodeCompound(new URL(link).hash).start, 0);
  assert.deepEqual(decodeCompound(new URL(link).hash), { ...plan, start: 0 });
  assert.match(shareLink(plan, true, page), /start=25000/);
});

test('the link is the page with only the inputs after the #', () => {
  assert.equal(shareLink(compoundDefaults(), true, `${page}#x`), page);
  assert.ok(shareLink(plan, true, page).startsWith(`${page}#`));
});

test('shareValues does not change the sharer’s own inputs', () => {
  const copy = { ...plan };
  shareValues(plan, false);
  assert.deepEqual(plan, copy);
});

test('compactMoney is short', () => {
  assert.equal(compactMoney(1_230_000), '$1.2M');
  assert.equal(compactMoney(2_000_000), '$2M');
  assert.equal(compactMoney(850_400), '$850K');
  assert.equal(compactMoney(9_400), '$9,400');
});

test('the card states the balance and term and agrees with the card’s own run', () => {
  const c = shareCard(plan, true);
  const r = simulateCompound(plan);
  assert.equal(c.balance, compactMoney(r.futureValue));
  assert.equal(c.title, `My plan: ${c.balance} in 25 years`);
  assert.equal(c.note, '');
});

test('without the opt-in the card calculates from $0 and says so', () => {
  const c = shareCard(plan, false);
  assert.equal(c.balance, compactMoney(simulateCompound({ ...plan, start: 0 }).futureValue));
  assert.match(c.note, /Starting savings aren't included/);
  const svg = cardSvg(plan, false);
  assert.match(svg, /Starting savings aren&#39;t included|Starting savings aren't included/);
  assert.doesNotMatch(svg, /25,000|25000/);
});

test('the card is a well-formed 1200x630 SVG with the headline and a chart', () => {
  const svg = cardSvg(plan, true);
  assert.match(svg, new RegExp(`viewBox="0 0 ${CARD_W} ${CARD_H}"`));
  assert.equal(CARD_W / CARD_H, 1200 / 630);
  assert.match(svg, /<polyline/);
  assert.match(svg, />\$[\d.]+[KMB]?</);
  assert.equal(svg.match(/<svg/g).length, 1);
});

test('the page links the card for previews', () => {
  const html = readFileSync(new URL('../site/compound.html', import.meta.url), 'utf8');
  for (const p of ['og:title', 'og:image', 'og:url', 'twitter:card', 'twitter:image'])
    assert.match(html, new RegExp(`(property|name)="${p}"`));
  assert.match(html, /summary_large_image/);
  assert.ok(readFileSync(new URL('../site/share-card.png', import.meta.url)).length > 1000);
});
