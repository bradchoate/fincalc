// Draws the retirement calculator's headline, summary cards and suggestions.
// The words and figures come from retire-summary.js.
import { money } from './retire-chart-data.js';
import { rateTone, withdrawalRate } from './retire-inputs.js';
import { headline, riskText } from './retire-summary.js';

const el = (tag, className, ...kids) => {
  const e = document.createElement(tag);
  if (className) e.className = className;
  e.append(...kids);
  return e;
};

const RATE_WORDS = { good: 'On the safe side', warn: 'Moderate', bad: 'Risky' };
// The withdrawal rate at which the gauge is full.
const GAUGE_FULL = 8;

function card(key, title, value, ...notes) {
  const li = el(
    'li',
    'retire-card',
    el('h2', 'retire-card-title', title),
    el('p', 'retire-card-value', value),
    ...notes,
  );
  li.dataset.card = key;
  return li;
}

const note = (text) => el('p', 'retire-card-note', text);

function rateCard(state) {
  const rate = withdrawalRate(state);
  const tone = rateTone(rate);
  const fill = el('span', 'retire-gauge-fill');
  fill.style.width = `${Math.min(100, (rate / GAUGE_FULL) * 100)}%`;
  const gauge = el('div', 'retire-gauge', fill);
  gauge.setAttribute('aria-hidden', 'true');
  const out = card(
    'rate',
    'Withdrawal rate',
    `${rate.toFixed(1)}%`,
    gauge,
    note(
      `${RATE_WORDS[tone]}: your yearly spending, plus the tax taken on it, as a share of savings.`,
    ),
  );
  out.dataset.tone = tone;
  return out;
}

function worstCard(worst, endAge) {
  const [first] = worst;
  const years = worst.map((w) => w.startYear).join(' or ');
  return card(
    'worst',
    'Worst time to retire',
    `Retiring in ${years} would have been toughest`,
    note(
      first.failedAge === null
        ? `Even from ${first.startYear}, ${money(first.left)} was left at age ${endAge} (today’s dollars).`
        : `From ${first.startYear}, the money ran out at age ${first.failedAge}.`,
    ),
  );
}

// `result`, `cards` and `nudges` are the three page sections. onApply(patch) is
// called when a suggestion is tapped.
export function createSummary({ result, cards, nudges }, onApply) {
  function noSuggestions() {
    nudges.hidden = true;
    nudges.replaceChildren();
  }

  return {
    // No result to summarise: say why, and clear everything that described one.
    message(text) {
      delete result.dataset.level;
      result.replaceChildren(el('p', '', text));
      cards.hidden = true;
      cards.replaceChildren();
      noSuggestions();
    },

    // `summary` is summarize()'s answer; `lasted` is the sentence under the headline.
    show(summary, state, lasted) {
      const h = headline(summary);
      const icon = el('span', '', `${h.icon} `);
      icon.setAttribute('aria-hidden', 'true');
      result.dataset.level = h.level;
      result.replaceChildren(
        el('p', 'retire-headline', icon, el('strong', '', h.title), ` ${h.text}`),
        el('p', 'retire-card-note', lasted),
      );
      const risk = card(
        'risk',
        'Odds you run out of money while alive',
        riskText(summary.risk),
        note('Across every market history, allowing for how long you may live.'),
      );
      risk.dataset.level = h.level;
      const list = el(
        'ul',
        'retire-card-row',
        risk,
        rateCard(state),
        card(
          'median',
          `Median money left at age ${summary.lifeAge}`,
          money(summary.medianLeft),
          note(
            `${summary.lifeAge < state.endAge ? 'Your life expectancy' : 'The end of your plan'}, in today’s dollars.`,
          ),
        ),
        worstCard(summary.worst, state.endAge),
      );
      // The row scrolls sideways on a phone, so the keyboard must reach it.
      list.tabIndex = 0;
      list.setAttribute('aria-label', 'Summary of your plan');
      const scrolled = cards.firstElementChild?.scrollLeft ?? 0;
      const focused = cards.contains(document.activeElement);
      cards.replaceChildren(list);
      cards.hidden = false;
      list.scrollLeft = scrolled;
      if (focused) list.focus({ preventScroll: true });
    },

    // The inputs have changed and the suggestions are being worked out again.
    stale() {
      for (const b of nudges.querySelectorAll('button')) b.disabled = true;
    },

    suggestions(list) {
      if (!list.length) return noSuggestions();
      const items = list.map((s) => {
        const b = el('button', 'ghost', el('strong', '', s.label));
        b.type = 'button';
        if (s.note) b.append(el('span', 'retire-card-note', s.note));
        b.addEventListener('click', () => {
          // This button is about to go; the headline is where the answer appears.
          result.focus({ preventScroll: true });
          onApply(s.patch);
        });
        return el('li', '', b);
      });
      nudges.replaceChildren(
        el('h2', '', 'What would fix it?'),
        el('p', 'retire-card-note', 'Tap one to try it. Each is worked out on its own.'),
        el('ul', 'retire-nudge-list', ...items),
      );
      nudges.hidden = false;
    },
  };
}
