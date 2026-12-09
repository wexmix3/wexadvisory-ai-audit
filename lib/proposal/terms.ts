import type { ProposalContent } from '@/types/audit';

// Engagement terms quoted in every automatic proposal. The prompt, the PDFs
// and the terms check all read these, so they cannot disagree. Change a price
// here only. Two ways to buy (Max, 2026-11-29, refined 2026-12-01). Products
// (ops dashboard, daily priorities email, Team answers) run free for 30 days,
// then setup from PRODUCT_FROM_USD. Custom builds get one fixed price
// estimated from hours, never below CUSTOM_BUILD_FROM_USD, half to start and
// half at go-live, no free trial. The monthly fee is set per client and never
// stated by a proposal. Automatic proposals pitch audit opportunities, which
// are custom builds, so they quote only the custom terms. The site
// (wex-advisory src/lib/solutions.ts) states the same terms; keep them in step.
export const BUILD_RATE_USD = 200; // internal only; also drives the audit's build-cost math (synthesize.ts)
export const EXTRA_HOUR_RATE_USD = 200; // change hours beyond what the monthly fee covers
export const TRAINING_RATE_USD = 200;
export const PRODUCT_FROM_USD = 1500; // products only: lowest setup we quote
export const CUSTOM_BUILD_FROM_USD = 3000;

/** "$1,000". ASCII only, safe for Helvetica. */
export function fmtUsd(n: number): string {
  return `$${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
}

/** Fixed-price estimate from build hours, each end rounded to the nearest $100, never below the custom-build floor. */
export function fixedPriceRange(hoursLow: number, hoursHigh: number): [number, number] {
  const price = (hours: number) => Math.max(CUSTOM_BUILD_FROM_USD, Math.round((hours * BUILD_RATE_USD) / 100) * 100);
  return [price(hoursLow), price(hoursHigh)];
}

// Printed verbatim in the PDF. ASCII only (Helvetica has no other glyphs).
// Kept to what one consultant can deliver: no lifetime access, no monthly
// sessions, no on-site visits.
export const TEAM_HANDOFF =
  'Every build includes a live walkthrough for your team, about an hour, on the tools as they run in ' +
  'your business. The session is recorded, and you keep the recording and a short written guide. ' +
  'While we are working together, there is a refresher each quarter and the guide is updated when ' +
  // No rate here (Max, 2026-12-07: no pricing in the free audit or its proposal); training is priced on the call.
  'the tools change. More training is available if your team wants it.';

// Printed verbatim in the PDF after TEAM HANDOFF. Same five promises as the
// wexadvisory.com FAQ ("What if the AI makes a mistake?") and the internal
// delivery standard (aios context/wex-delivery-standard.md, 2026-12-06);
// change all three together. ASCII only.
export const BEFORE_GO_LIVE =
  'Nothing goes live until it has been tested. Before launch, the build is checked against real past ' +
  'examples from your business, then it runs alongside your team for about a week so you can compare ' +
  'its work with theirs. Anything that moves money, messages a customer or cannot be undone waits for a ' +
  'person on your team to approve it. Every AI account it uses has a hard monthly spending cap, and it ' +
  'keeps a log of what it did and why, so any mistake can be traced and fixed.';

// Printed verbatim in the PDF's AFTER LAUNCH box, after the model's own
// sentence on what upkeep covers for this company. The model is told not to
// restate these terms at length, so the full wording lives only here.
export const CUSTOM_BUILD_TERMS =
  // No price figure here (Max, 2026-12-07: no pricing in the free audit or its proposal).
  'This is a custom build: one fixed price, agreed on a 30-minute call with your numbers before work starts. ' +
  'Half is due to start and half at go-live. Upkeep after launch is quoted with the build, so the ' +
  'monthly cost is in writing before you say yes. Never billed hour by hour.';

// Terms the model must not introduce. A proposal that quotes a rate or a
// promise we do not offer is worse than no proposal, so this throws and the
// pipeline records the failure and alerts. negatable: a match right after
// "never"/"not"/"no" is the correct statement, not a violation.
const OFF_TERMS: { pattern: RegExp; label: string; negatable?: boolean }[] = [
  { pattern: /retainer/i, label: 'a retainer (the monthly fee is upkeep set per client, not a retainer)', negatable: true },
  // Billing language is about our invoices; client staff are "paid", not "billed".
  { pattern: /\bbilled\s+(?:hourly|by the hour|per hour|hour by hour|on an hourly basis)\b/i, label: 'hourly billing', negatable: true },
  { pattern: /\bhourly\s+(?:maintenance|support|upkeep|billing)\b/i, label: 'hourly maintenance', negatable: true },
  { pattern: /\bmaintenance rate\b/i, label: 'a maintenance rate (retired 2026-11-02)' },
  // "as needed" only next to a billing word: "fixes as needed when APIs change" describes work, not invoices.
  {
    pattern: /\b(?:billed|billing|hourly|per hour|rate)\b[^.\n]{0,40}\bas[- ]needed\b|\bas[- ]needed\b[^.\n]{0,25}\b(?:billed|billing|rate)\b/i,
    label: '"as needed" billing',
    negatable: true,
  },
  // Proposals pitch custom builds, which have no free trial (2026-11-29).
  // Tool trials ("Zapier has a free trial") are not ours, so only our own offer wording is matched.
  // "Make.com has a free 14-day trial" must pass: a false positive throws the
  // whole proposal away, which costs more than a missed trial sentence.
  {
    pattern: /\b(?:start|begin|book)s?\s+(?:with\s+)?(?:the|a|your|our)\s+(?:\d+[- ]day\s+free|free(?:\s+\d+[- ]day)?)\s+trial\b|\b(?:free(?:\s+\d+[- ]day)?|\d+[- ]day\s+free)\s+trial\s+on\s+(?:your|their)\s+(?:real\s+|own\s+)?data\b|\b(?:our|a|the)\s+(?:\d+[- ]day\s+free|free(?:\s+\d+[- ]day)?)\s+trial\s+is\s+included\b|\btry\s+(?:it|this|the build)\s+(?:for\s+)?free\b/i,
    label: 'a free trial (custom builds have none)',
    negatable: true,
  },
  { pattern: /lifetime access/i, label: 'lifetime access' },
  { pattern: /on-?site (visit|training|session)/i, label: 'on-site visits' },
];

const NEGATION = /\b(?:never|not|no|isn't|aren't|nothing)\b[^.\n]{0,20}$/i;

const HOURLY_RATE = /\$\s?(\d[\d,]*)\s*(?:\/\s*h(?:ou)?r|per hour|an hour)/gi;
const MONTHLY_FIGURE = /\$\s?(\d[\d,]*(?:\.\d+)?)\s*(k)?\s*(?:\/\s*mo(?:nth)?\b|per\s+month\b|a\s+month\b|each\s+month\b|every\s+month\b|monthly\b)/gi;
const SETUP_FIGURE_BEFORE = /\$\s?(\d[\d,]*(?:\.\d+)?)\s*(k)?\s*(?:one[- ]time\s+)?set-?up\b/gi;
const SETUP_FIGURE_AFTER = /\bset-?up(?:\s+fee)?(?:\s+(?:is|of|at|costs?|runs?))?\s*[:(]?\s*\$\s?(\d[\d,]*(?:\.\d+)?)\s*(k)?/gi;
// A build price stated as the fixed price itself: "fixed price of $2,400",
// "fixed price, about $1,800", "$2,400 fixed price". A figure elsewhere in the
// sentence ("one fixed price and saves you $2,000") is not a build price.
const BUILD_FIGURES = [
  /\bfixed[- ]price\b,?(?:\s+(?:of|is|at|around|about|roughly|from|starting at|just))*\s*:?\s*\$\s?(\d[\d,]*(?:\.\d+)?)\s*(k)?/gi,
  /\$\s?(\d[\d,]*(?:\.\d+)?)\s*(k)?\s+fixed[- ]price\b/gi,
  // Our price in other words: "an investment of $8,000", "priced at $5k", "the build costs $6,000".
  /\b(?:investment|priced at|price (?:of|is)|(?:build|project|engagement) (?:costs?|price)(?: is| of)?)\b[^.\n$]{0,20}\$\s?(\d[\d,]*(?:\.\d+)?)\s*(k)?/gi,
];
// Payback depends on a price we have not set yet, so our own fields never claim one.
const PAYBACK = /\bpay(?:s|ing)?[- ]?back\b|\bpays for itself\b/i;

// A $/month or setup figure is checked only when its sentence names our plan.
// Tool prices ("Zapier $20/month", "$0 setup"), client savings and the
// client's current setup never carry these words. Broader cues ("trial",
// "after launch", "Wex") also sit beside tool prices, so they are left out.
const OUR_PLAN = /\b(?:founding|our plan|monthly plan|our fee|monthly fee|change hours|included hours|the plan (?:is|costs)|upkeep (?:is|costs|runs))\b/i;
// Our monthly fees start at $200 (internal floor); smaller figures in a plan
// sentence are tool prices ("Make.com's monthly fee is $9/month"), not ours.
const OUR_MONTHLY_MIN_USD = 100;
const OUR_SETUP = /\b(?:founding|our plan|monthly plan|our fee|signing|go-live|keep it|half)\b/i;
// "$45/hr coordinator" is the client's staff cost, not a rate we quote.
const STAFF = /\b(?:coordinator|clerk|admin|assistant|staff|team member|employee|bookkeeper|manager|hire|labou?r)\b/i;

// A "." between digits ($10.59) or inside a domain (Make.com) is not a sentence end.
const SENTENCE_END = /[;\n]|\.(?![\w])/g;

function sentenceAround(text: string, index: number): string {
  let start = 0;
  let end = text.length;
  for (const m of text.matchAll(SENTENCE_END)) {
    const i = m.index ?? 0;
    if (i < index) start = i + 1;
    else { end = i; break; }
  }
  return text.slice(start, end);
}

function amountOf(digits: string, k: string | undefined): number {
  return Number(digits.replace(/,/g, '')) * (k ? 1000 : 1);
}

/** Every terms problem in a proposal, without throwing. */
export function proposalTermsProblems(content: ProposalContent): string[] {
  const problems: string[] = [];

  if (typeof content.ongoingSupportDescription !== 'string' || !content.ongoingSupportDescription.trim()) {
    problems.push('ongoingSupportDescription is missing or empty');
  }

  // Fields where we state our own terms. executiveSummary and opportunities
  // are left out on purpose: they describe the client's business, which
  // legitimately quotes tool prices, the client's own retainers, and staff
  // hourly costs. A false positive throws away a paid proposal with no retry.
  const ours: [string, string][] = [
    ['engagementScope', content.engagementScope ?? ''],
    ['engagementTimeline', content.engagementTimeline ?? ''],
    ['ongoingSupportDescription', content.ongoingSupportDescription ?? ''],
    ['nextStep', content.nextStep ?? ''],
    ['emailBody', content.emailBody ?? ''],
  ];

  for (const [field, text] of ours) {
    for (const { pattern, label, negatable } of OFF_TERMS) {
      const m = pattern.exec(text);
      if (!m) continue;
      if (negatable && NEGATION.test(text.slice(Math.max(0, m.index - 30), m.index))) continue;
      problems.push(`${field} mentions ${label}`);
    }

    for (const m of text.matchAll(MONTHLY_FIGURE)) {
      const amount = amountOf(m[1], m[2]);
      // The monthly fee is set per client (2026-12-01): a proposal never states one.
      if (amount >= OUR_MONTHLY_MIN_USD && OUR_PLAN.test(sentenceAround(text, m.index ?? 0))) {
        problems.push(`${field} quotes ${fmtUsd(amount)} a month; the monthly fee is set per client, not in the proposal`);
      }
    }
    for (const re of [SETUP_FIGURE_BEFORE, SETUP_FIGURE_AFTER]) {
      for (const m of text.matchAll(re)) {
        const amount = amountOf(m[1], m[2]);
        if (amount < PRODUCT_FROM_USD && OUR_SETUP.test(sentenceAround(text, m.index ?? 0))) {
          problems.push(`${field} quotes ${fmtUsd(amount)} setup; setup starts at ${fmtUsd(PRODUCT_FROM_USD)}`);
        }
      }
    }
    // No build price at all: the free audit and its proposal never quote one;
    // the price is set on a call (Max, 2026-12-07). Was: only prices under the floor.
    for (const re of BUILD_FIGURES) {
      for (const m of text.matchAll(re)) {
        const amount = amountOf(m[1], m[2]);
        problems.push(`${field} quotes a ${fmtUsd(amount)} build price; proposals never state one (price is set on a call)`);
      }
    }
    if (PAYBACK.test(text)) {
      problems.push(`${field} claims a payback, which depends on a price set on the call`);
    }
  }

  // We quote no hourly rate at all (Max, 2026-12-07: no pricing in the free
  // audit or its proposal; was: only rates we charge). emailBody is exempt
  // (unchanged from before 2026-11-02): it opens with what we found, which
  // often cites the client's staff cost. Elsewhere a staff word in the
  // sentence marks the figure as the client's.
  for (const [field, text] of ours.filter(([f]) => f !== 'emailBody')) {
    for (const match of text.matchAll(HOURLY_RATE)) {
      const rate = Number(match[1].replace(/,/g, ''));
      if (!STAFF.test(sentenceAround(text, match.index ?? 0))) {
        problems.push(`${field} quotes $${rate}/hr; proposals state no rates (price is set on a call)`);
      }
    }
  }

  return problems;
}

export function assertProposalTerms(content: ProposalContent): void {
  const problems = proposalTermsProblems(content);
  if (problems.length > 0) {
    throw new Error(`Proposal failed the terms check: ${problems.join('; ')}`);
  }
}
