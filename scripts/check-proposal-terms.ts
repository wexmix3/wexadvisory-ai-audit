// Checks lib/proposal/terms.ts: the terms gate every auto-proposal passes
// through, and the plan wording printed in the PDF. Structure and invariants
// only, never exact-match on generated wording. No API calls.
// Run: node --experimental-strip-types scripts/check-proposal-terms.ts

import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BUILD_RATE_USD,
  CUSTOM_BUILD_FROM_USD,
  CUSTOM_BUILD_TERMS,
  TEAM_HANDOFF,
  BEFORE_GO_LIVE,
  fixedPriceRange,
  fmtUsd,
  proposalTermsProblems,
  assertProposalTerms,
} from '../lib/proposal/terms.ts';
import type { ProposalContent } from '../types/audit';

let checks = 0;
async function check(name: string, fn: () => void | Promise<void>) {
  await fn();
  checks++;
  console.log(`  ok  ${name}`);
}

function proposal(over: Partial<ProposalContent> = {}): ProposalContent {
  return {
    contactFirstName: 'Dana',
    companyName: 'Acme Dental',
    companyUrl: 'https://acmedental.example',
    preparedDate: 'November 02, 2026',
    executiveSummary: 'Acme Dental loses front-desk time to insurance checks; the audit found $29K-$59K a year in savings.',
    opportunities: [
      {
        title: 'Insurance eligibility checks',
        currentState: 'Front desk checks each patient by phone the day before.',
        proposedApproach: 'A Make.com scenario pulls eligibility from the payer portal each night.',
        estimatedSavings: 40000,
        estimatedSavingsConservative: 20000,
        timelineWeeks: 3,
        buildHoursLow: 12,
        buildHoursHigh: 20,
      },
    ],
    totalSavingsBest: 59000,
    totalSavingsConservative: 29000,
    totalOpportunities: 4,
    costOfDoingNothing: { hoursPerMonth: 65, annualLaborCost: 46800, savingsBest: 40000, savingsConservative: 20000 },
    engagementScope: '- Build the nightly eligibility check in Make.com\n- Daily exceptions list to the front desk',
    engagementTimeline: 'Phase 1 (Weeks 1-4): eligibility check live. After launch: upkeep.',
    ongoingSupportDescription: 'Upkeep covers keeping the payer connections working and small changes as your schedule rules shift.',
    nextStep: 'Book a 30-minute call to get the fixed quote.',
    emailSubject: 'Acme Dental: $29K-$59K in front-desk time',
    emailBody: 'Hi Dana,\n\nWe found $29K-$59K a year.\n\nThe build gets one fixed price before any work starts.\n\nMax Wexley, Wex Advisory',
    ...over,
  };
}

function fails(over: Partial<ProposalContent>): boolean {
  return proposalTermsProblems(proposal(over)).length > 0;
}

console.log('check-proposal-terms');

await check('clean proposal passes (and assertProposalTerms does not throw)', () => {
  assert.deepEqual(proposalTermsProblems(proposal()), []);
  assertProposalTerms(proposal());
});

await check('monthly fee: any figure for our plan fails (set per client since 2026-12-01)', () => {
  assert.equal(fails({ ongoingSupportDescription: 'The monthly plan is $500/month and covers upkeep.' }), true);
  assert.equal(fails({ ongoingSupportDescription: 'The monthly plan is $350/month and covers upkeep.' }), true);
  assert.equal(fails({ emailBody: 'After launch the monthly plan is $350 per month.' }), true);
  assert.equal(fails({ nextStep: 'Keep it at the founding price of $300 monthly.' }), true);
  assert.equal(fails({ ongoingSupportDescription: 'Upkeep is $400 a month.' }), true);
  assert.equal(fails({ ongoingSupportDescription: 'The monthly fee is quoted with the build.' }), false);
  assert.equal(fails({ ongoingSupportDescription: 'Upkeep covers keeping Zapier ($20/month) running.' }), false);
  // Tool prices in a plan-worded sentence are not our fee.
  assert.equal(fails({ engagementScope: "- Make.com's monthly fee is $9/month" }), false);
  assert.equal(fails({ ongoingSupportDescription: 'Upkeep of the Zapier connection is $20/month.' }), false);
  // By design a figure with no plan word is not ours: tool prices sit beside "trial", "Wex", "after launch".
  for (const line of [
    '- Wex configures Zapier ($20/month) and Make.com',
    '- Zapier has a free trial, then $20/month',
    'After launch, Zapier costs $20/month on your side.',
    'Phase 1: go-live of the Make.com scenario ($9/month)',
  ]) assert.equal(fails({ engagementScope: line }), false, line);
});

await check('setup fee: at or above the $1,500 floor passes, below it fails', () => {
  assert.equal(fails({ engagementTimeline: 'If you keep it: $1,500 setup, half at signing.' }), false);
  assert.equal(fails({ emailBody: 'The setup fee is $2,000, half at signing.' }), false);
  assert.equal(fails({ engagementTimeline: 'If you keep it: $1,000 setup, half at signing.' }), true);
  // Tool and client setup prices are not ours.
  for (const line of ['- Twilio: $0 setup, $1/month per number', 'Your current setup costs $2,000.', '- HubSpot onboarding setup: $3,000 one-time (their price)'])
    assert.equal(fails({ engagementScope: line }), false, line);
});

await check('hourly: any rate we quote fails (no pricing, 2026-12-07); client staff rates pass', () => {
  assert.equal(fails({ engagementScope: '- Extra change hours at $200/hr' }), true);
  assert.equal(fails({ engagementScope: '- Extra change hours at $150/hr' }), true);
  assert.equal(fails({ engagementScope: '- Training at $200 per hour' }), true);
  assert.equal(fails({ engagementScope: '- Replace the $45/hr coordinator data entry' }), false);
});

await check('off terms: retainer and hourly / as-needed support fail', () => {
  assert.equal(fails({ ongoingSupportDescription: 'A monthly retainer covers changes.' }), true);
  assert.equal(fails({ engagementTimeline: 'After launch: support billed hourly as needed.' }), true);
  assert.equal(fails({ ongoingSupportDescription: 'Hourly maintenance covers fixes.' }), true);
  assert.equal(fails({ emailBody: 'Support after launch is billed at our rate as needed.' }), true);
});

await check('negated terms and "as needed" work (not billing) pass', () => {
  assert.equal(fails({ emailBody: 'Custom work is one fixed price, never billed by the hour.' }), false);
  assert.equal(fails({ emailBody: 'We do not use retainers.' }), false);
  assert.equal(fails({ engagementTimeline: 'No hourly billing, no retainer.' }), false);
  assert.equal(fails({ ongoingSupportDescription: 'Covers monitoring, support and fixes as needed when APIs change.' }), false);
});

await check('client staff cost and tool prices outside our fields pass', () => {
  const p = proposal({
    executiveSummary: 'Automation frees up 10 hours a week of a $40/hr coordinator; Zapier costs $20/month.',
    opportunities: [{
      ...proposal().opportunities[0],
      currentState: 'A $40/hr coordinator re-keys claims; they pay a billing retainer and use Zapier at $20/month.',
      proposedApproach: 'Zapier costs $20/month; frees up 10 hours a week of a $40/hr coordinator.',
    }],
  });
  assert.deepEqual(proposalTermsProblems(p), []);
});

await check('tool prices and savings inside our fields pass', () => {
  assert.equal(fails({ engagementScope: '- Set up Zapier, which costs $20/month' }), false);
  assert.equal(fails({ emailBody: 'This saves your team about $4K a month in staff time.' }), false);
  // Bare tool prices in the scope list: the model is shown tool pricing and names the tools.
  for (const line of [
    '- Zapier $20/month',
    '- Build it in Airtable ($24/mo)',
    '- Make.com plan ($29/month) runs the scenarios',
    '- Build on Make.com at $9/month',
    '- Twilio number at $2/month plus usage',
  ]) assert.equal(fails({ engagementScope: line }), false, line);
  assert.equal(fails({ emailBody: 'Expect about $3,000 a month back.' }), false);
  // Client staff cost in our fields is not a rate we quote.
  assert.equal(fails({ engagementScope: '- Replace the $45/hr coordinator data entry' }), false);
  assert.equal(fails({ engagementScope: '- Frees 10 hrs a week of a $45 an hour clerk' }), false);
  // A tool word does not excuse a wrong number for our own plan.
  assert.equal(fails({ ongoingSupportDescription: 'Our plan costs $350/month for the tools.' }), true);
  assert.equal(fails({ ongoingSupportDescription: 'After launch the monthly plan is $300/month.' }), true);
  assert.equal(fails({ nextStep: 'Setup is $1,000 if you keep it.' }), true);
});

await check('free trial: offering one fails, tool trials and "no free trial" pass', () => {
  assert.equal(fails({ nextStep: 'Book a 30-minute call to start the free trial.' }), true);
  assert.equal(fails({ emailBody: 'You can try it free for 30 days on your real data.' }), true);
  assert.equal(fails({ emailBody: 'It starts with a free 30-day trial.' }), true);
  assert.equal(fails({ emailBody: 'Start with a free trial on your real data.' }), true);
  assert.equal(fails({ emailBody: 'A 30-day free trial is included.' }), true);
  assert.equal(fails({ engagementScope: '- Zapier has a free trial, then $20/month' }), false);
  assert.equal(fails({ engagementScope: '- Make.com has a free 14-day trial.' }), false);
  assert.equal(fails({ emailBody: 'There is no free trial; the price is fixed before work starts.' }), false);
});

await check('custom price: any build price or payback fails (price is set on a call, Max 2026-12-07); savings pass', () => {
  assert.equal(fails({ emailBody: 'The build is one fixed price of $2,400.' }), true);
  assert.equal(fails({ nextStep: 'A fixed price of about $1,800 covers Phase 1.' }), true);
  assert.equal(fails({ emailBody: `The build is one fixed price, from ${fmtUsd(CUSTOM_BUILD_FROM_USD)}.` }), true);
  assert.equal(fails({ emailBody: 'The build is one fixed price of $4,000.' }), true);
  assert.equal(fails({ engagementScope: '- An investment of $8,000 for Phase 1' }), true);
  assert.equal(fails({ emailBody: 'The project costs $6,500 in total.' }), true);
  assert.equal(fails({ emailBody: 'It pays back in about three months.' }), true);
  assert.equal(fails({ emailBody: 'The build pays for itself quickly.' }), true);
  assert.equal(fails({ emailBody: 'The price is set on a 30-minute call with your numbers.' }), false);
  // Savings and tool prices beside "fixed price" are not a build price.
  assert.equal(fails({ emailBody: 'The build is one fixed price and saves you $2,000 in labor.' }), false);
  assert.equal(fails({ emailBody: 'One fixed price covers it, replacing $1,200 of software.' }), false);
  assert.equal(fails({ emailBody: 'One fixed price, so the $500 tool stays.' }), false);
  assert.equal(fails({ engagementScope: '- Phase 1 at a $2,400 fixed price' }), true);
  assert.equal(fails({ emailBody: 'It saves about $2,000 a month. The build is one fixed price.' }), false);
});

await check('empty ongoingSupportDescription fails', () => {
  assert.equal(fails({ ongoingSupportDescription: '' }), true);
  assert.equal(fails({ ongoingSupportDescription: '   ' }), true);
  assert.throws(() => assertProposalTerms(proposal({ ongoingSupportDescription: '' })), /terms check/);
});

await check('PDF wording is ASCII only, carries every constant, and passes its own gate', () => {
  for (const text of [CUSTOM_BUILD_TERMS, TEAM_HANDOFF, BEFORE_GO_LIVE]) {
    assert.match(text, /^[\x20-\x7E]*$/, 'non-ASCII or control character in PDF wording');
    assert.doesNotMatch(text, / x /, '"x" used as multiply');
  }
  // Max 2026-12-07: no pricing in the free audit or its proposal.
  assert.doesNotMatch(CUSTOM_BUILD_TERMS, /\$\s?\d/, 'CUSTOM_BUILD_TERMS states a price');
  assert.doesNotMatch(BEFORE_GO_LIVE, /\$\s?\d/, 'BEFORE_GO_LIVE states a price');
  assert.doesNotMatch(TEAM_HANDOFF, /\$\s?\d/, 'TEAM_HANDOFF states a price');
  // Max 11-02: the build rate stays internal; prospects see only the fixed price.
  assert.ok(!CUSTOM_BUILD_TERMS.includes(`${fmtUsd(BUILD_RATE_USD)}/hr`), 'CUSTOM_BUILD_TERMS shows the internal build rate');
  assert.doesNotMatch(CUSTOM_BUILD_TERMS, /trial/i, 'custom builds have no free trial (2026-11-29)');
  // If the model echoes either text verbatim, the gate must not throw.
  assert.deepEqual(proposalTermsProblems(proposal({ emailBody: CUSTOM_BUILD_TERMS, ongoingSupportDescription: TEAM_HANDOFF })), []);
  assert.deepEqual(proposalTermsProblems(proposal({ emailBody: BEFORE_GO_LIVE })), []);
});

await check('fixed-price range rounds to $100, follows the build rate and never goes below the floor', () => {
  assert.deepEqual(fixedPriceRange(12, 20), [CUSTOM_BUILD_FROM_USD, 20 * BUILD_RATE_USD]);
  assert.deepEqual(fixedPriceRange(20, 30), [20 * BUILD_RATE_USD, 30 * BUILD_RATE_USD]);
  assert.deepEqual(fixedPriceRange(2, 5), [CUSTOM_BUILD_FROM_USD, CUSTOM_BUILD_FROM_USD]);
  const [lo, hi] = fixedPriceRange(12.3, 19.7);
  assert.equal(lo % 100, 0);
  assert.equal(hi % 100, 0);
  assert.ok(lo <= hi);
  assert.equal(fmtUsd(1000), '$1,000');
});

// Render check. proposal-pdf.tsx is TSX with "@/" imports, which strip-types
// cannot load, so this goes through jiti (already in node_modules via eslint
// and tailwind). Skipped with a note if that is unavailable.
await (async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  let generateProposalPDF: ((c: ProposalContent) => Promise<Buffer>) | undefined;
  try {
    const { createJiti } = await import('jiti');
    const jiti = createJiti(import.meta.url, { jsx: { runtime: 'automatic' }, alias: { '@': root } });
    ({ generateProposalPDF } = await jiti.import<{ generateProposalPDF: (c: ProposalContent) => Promise<Buffer> }>(
      path.join(root, 'lib/pdf/proposal-pdf.tsx'),
    ));
  } catch (err) {
    console.log(`  skip render check: could not load proposal-pdf.tsx (${(err as Error).message.split('\n')[0]})`);
    return;
  }
  await check('proposal PDF renders to a non-empty buffer', async () => {
    const buf = await generateProposalPDF!(proposal());
    assert.ok(Buffer.isBuffer(buf) && buf.length > 1000, 'PDF buffer is empty');
    assert.equal(buf.subarray(0, 5).toString(), '%PDF-');
    const out = process.env.TERMS_PDF_OUT;
    if (out) writeFileSync(out, buf);
  });
})();

console.log(`check-proposal-terms: ${checks} checks passed`);
