// Checks the code-computed numbers in lib/ai/opportunity-math.ts.
// Structure and numbers only, never generated wording.
// Run: node --experimental-strip-types scripts/check-opportunity-math.ts

import assert from 'node:assert/strict';
import {
  attachAuditFigures,
  computeWorthAutomatingScore,
  exactDollarFigures,
  dropUnworthyOpportunities,
  failsWorthAutomating,
  fmtRange,
  opportunityMathIssues,
  opportunityMathNotes,
  verifyOpportunityMath,
} from '../lib/ai/opportunity-math.ts';
import { pdfSafeGlyphs, stripEmDashes, stripEmDashesDeep } from '../lib/ai/plain-text.ts';
import { detectTechFromContent } from '../lib/research/tech-detector.ts';
import type { AuditReportData, OpportunityItem, ProposalContent, WorthAutomating } from '../types/audit';

const RATE = 200;
let checks = 0;
function check(name: string, fn: () => void) {
  fn();
  checks++;
  console.log(`  ok  ${name}`);
}

const GOOD_WORTH: WorthAutomating = { minutesPerRun: 12, runsPerMonth: 480, skillGap: 1, mistakeCost: 2, needsTheirData: 2 };

function opp(over: Partial<OpportunityItem> = {}): OpportunityItem {
  return {
    id: 'opp-001',
    department: 'Sales',
    title: 'Follow-up emails',
    workflowDescription: 'Rep copies each lead into a template and sends it by hand after every call.',
    opportunityDescription: 'HubSpot sequence sends it.',
    frequency: 'Daily',
    hoursPerMonth: 96, // whole team: 480 runs x 12 min
    fteCountAffected: 3,
    fullyLoadedHourlyRate: 45,
    annualLaborCost: 51840,
    automationCeilingPct: 75,
    annualSavings: 38880,
    confidenceLevel: 'high',
    complexity: 'low',
    implementationWeeks: 3,
    implementationCostLow: 1500,
    implementationCostHigh: 4000,
    roiMonths: 1,
    recommendedTools: [{ name: 'HubSpot Sequences', purpose: 'cadences', pricing: '$45/mo' }],
    quickWin: true,
    ...over,
  };
}

function phase(items: AuditReportData['implementationRoadmap']['phase1']['items'], totalInvestment: number) {
  return { name: 'P', durationWeeks: 4, items, totalInvestment, totalSavings: 1000 };
}

function report(opps: OpportunityItem[], over: Partial<AuditReportData> = {}): AuditReportData {
  return {
    executiveSummary: {
      headline: 'Acme could save $999K/year by automating 4 workflows',
      totalAnnualSavings: 999000,
      quickWinSavings: 1,
      topOpportunity: 'x',
      urgencyNote: 'x',
      confidenceStatement: 'x',
    },
    scores: {} as AuditReportData['scores'],
    opportunities: opps,
    implementationRoadmap: { phase1: phase([], 5000), phase2: phase([], 15000), phase3: phase([], 35000) },
    nextSteps: { immediate: ['a'] },
    ...over,
  };
}

console.log('check-opportunity-math');

check('range math: conservative = half of best, totals and headline range', () => {
  const r = verifyOpportunityMath(
    report([opp(), opp({ id: 'opp-002', title: 'Invoices', hoursPerMonth: 20, fteCountAffected: 1, annualSavings: 0 })]),
    { buildRateUsd: RATE },
  );
  const [a, b] = r.opportunities;
  assert.equal(a.annualSavings, 38880);
  assert.equal(a.annualSavingsConservative, 19440);
  // 20 * 45 * 1 * 12 * 0.75 = 8100 (claimed 0 -> recomputed)
  assert.equal(b.annualSavings, 8100);
  assert.equal(b.annualSavingsConservative, 4050);
  assert.equal(r.executiveSummary.totalAnnualSavings, 46980);
  assert.equal(r.executiveSummary.totalAnnualSavingsConservative, 23490);
  assert.ok(r.executiveSummary.headline.includes('$23K-$47K'), r.executiveSummary.headline);
  assert.ok(!r.executiveSummary.headline.includes('$999K'));
  assert.deepEqual(a.inputSources, {
    hours: 'industry benchmark estimate',
    rate: 'industry benchmark estimate',
    automationShare: 'industry benchmark estimate',
  });
});

check('people sharing a task never multiply its hours (Piece of Cake audit, 2026-11-08)', () => {
  // Real stored opportunity: 480 runs x 15 min = 120 h for the whole team of 4.
  // The old formula multiplied by 4 and reported $161,280.
  const real = opp({ hoursPerMonth: 120, fteCountAffected: 4, fullyLoadedHourlyRate: 35, automationCeilingPct: 80, annualSavings: 161280, annualLaborCost: 201600, worthAutomating: { minutesPerRun: 15, runsPerMonth: 480, skillGap: 1, mistakeCost: 2, needsTheirData: 2 }, buildHoursLow: 10, buildHoursHigh: 20 });
  const r = verifyOpportunityMath(report([real]), { buildRateUsd: RATE });
  assert.equal(r.opportunities[0].annualSavings, 40320); // 120 x 35 x 12 x 0.8
  assert.equal(r.opportunities[0].annualLaborCost, 50400);
  assert.equal(r.opportunities[0].annualSavingsConservative, 20160);
  const solo = verifyOpportunityMath(report([{ ...real, fteCountAffected: 1 }]), { buildRateUsd: RATE });
  assert.equal(solo.opportunities[0].annualSavings, r.opportunities[0].annualSavings);
  assert.deepEqual(opportunityMathNotes(r), []); // runs x minutes matches the stated total
});

check('tools are matched as whole words (Piece of Cake site said "asap", not SAP)', () => {
  assert.deepEqual(detectTechFromContent('Book your move ASAP. Big promotion this week, wear slacks.'), []);
  assert.deepEqual(detectTechFromContent('We run SAP S/4HANA, Notion and slack.com'), ['notion', 'slack', 'sap']);
});

check('roadmap savings come from opportunities, never the model (live Piece of Cake audit, 2026-11-09)', () => {
  // Live audit 1709cf1c: Scale phase items carried no savings, so the model's
  // phase total of $487,000 printed under a $194K report total.
  const o = (id: string, title: string, s: number) => opp({ id, title, annualSavings: s, hoursPerMonth: s / (45 * 12 * 0.75) });
  const opps = [o('opp-001', 'Quote follow-up', 70560), o('opp-002', 'Crew scheduling', 36960), o('opp-003', 'Review response drafting', 34944)];
  const item = (title: string, opportunityId: string | null, estimatedSavings = 999999) => ({ title, description: 'x', weeks: 2, buildHours: 10, estimatedCost: 1, estimatedSavings, opportunityId });
  const r = verifyOpportunityMath(report(opps, {
    implementationRoadmap: {
      phase1: { ...phase([item('Deploy automated quote follow-up sequence (HubSpot + Twilio)', 'opp-001'), item('Review response drafting', null)], 1), totalSavings: 132384 },
      phase2: { ...phase([item('Build crew scheduling', 'opp-002'), item('Quote follow-up again', 'opp-001')], 1), totalSavings: 61152 },
      phase3: { ...phase([item('Expand HubSpot CRM', null), { ...item('Lead scoring', null), estimatedSavings: undefined as unknown as number }], 1), totalSavings: 487000 },
    },
  }), { buildRateUsd: RATE });
  const rm = r.implementationRoadmap;
  // By id even when the title differs; by title when the id is null; each opportunity once.
  assert.deepEqual(rm.phase1.items.map((i) => i.estimatedSavings), [70560, 34944]);
  assert.deepEqual(rm.phase2.items.map((i) => i.estimatedSavings), [36960, 0]);
  assert.deepEqual(rm.phase3.items.map((i) => i.estimatedSavings), [0, 0]);
  assert.equal(rm.phase3.totalSavings, 0);
  const phases = rm.phase1.totalSavings + rm.phase2.totalSavings + rm.phase3.totalSavings;
  assert.equal(phases, r.executiveSummary.totalAnnualSavings);
  assert.equal(rm.phase1.totalInvestment, 4000); // investment still from build hours
  assert.deepEqual(opportunityMathNotes(r).filter((n) => n.includes('roadmap')), []);
  // A roadmap naming no opportunity is noted (log-only), never a retry.
  const none = verifyOpportunityMath(report(opps, { implementationRoadmap: { phase1: phase([item('Something unrelated', null)], 1), phase2: phase([], 1), phase3: phase([], 1) } }), { buildRateUsd: RATE });
  assert.ok(opportunityMathNotes(none).some((n) => n.includes('no roadmap item maps')));
  assert.ok(!opportunityMathIssues(none).some((n) => n.includes('roadmap')));
});

check('dropping an opportunity removes its roadmap item by id even when titles differ', () => {
  const good = (id: string, s: number) => opp({ id, title: id, worthAutomating: GOOD_WORTH, annualSavings: s, hoursPerMonth: s / (45 * 12 * 0.75) });
  const bad = opp({ id: 'bad', title: 'Generic thing', worthAutomating: { ...GOOD_WORTH, needsTheirData: 0 } });
  const it = (title: string, opportunityId: string) => ({ title, description: 'x', weeks: 1, buildHours: 5, estimatedCost: 1, estimatedSavings: 0, opportunityId });
  const v = verifyOpportunityMath(report([good('a', 30000), good('b', 20000), good('c', 10000), bad], {
    implementationRoadmap: { phase1: phase([it('Roll out the generic thing', 'bad'), it('Ship A', 'a')], 1), phase2: phase([], 1), phase3: phase([], 1) },
  }), { buildRateUsd: RATE });
  const d = dropUnworthyOpportunities(v);
  assert.deepEqual(d.data.implementationRoadmap.phase1.items.map((i) => i.title), ['Ship A']);
  assert.equal(d.data.implementationRoadmap.phase1.totalSavings, 30000);
});

check('characters the PDF font cannot draw become ASCII (live: "booking → crew assignment")', () => {
  assert.equal(pdfSafeGlyphs('orchestrate booking confirmation → crew assignment → customer notification'), 'orchestrate booking confirmation -> crew assignment -> customer notification');
  assert.equal(pdfSafeGlyphs('≤ 4 weeks, ≥ 3 quotes, back ← here'), '<= 4 weeks, >= 3 quotes, back <- here');
  assert.deepEqual(stripEmDashesDeep({ a: ['x → y — z'] }), { a: ['x -> y, z'] });
});

check('headline: existing range is replaced whole, not appended to', () => {
  const base = report([opp()]);
  base.executiveSummary.headline = 'Could save $100K-$200K/year';
  const r = verifyOpportunityMath(base, { buildRateUsd: RATE });
  assert.equal((r.executiveSummary.headline.match(/\$/g) ?? []).length, 2, r.executiveSummary.headline);
  // Idempotent: running twice gives the same headline.
  const r2 = verifyOpportunityMath(r, { buildRateUsd: RATE });
  assert.equal(r2.executiveSummary.headline, r.executiveSummary.headline);
  assert.equal(fmtRange(1300000, 650000), '$650K-$1.3M');
  assert.equal(fmtRange(0, 0), '$0');
  assert.equal(fmtRange(400, 200), '$200-$400');
});

check('>20% override still works, within 20% keeps the model figure', () => {
  const off = verifyOpportunityMath(report([opp({ annualSavings: 64800 })]), { buildRateUsd: RATE });
  assert.equal(off.opportunities[0].annualSavings, 38880);
  assert.equal(off.opportunities[0].annualLaborCost, 51840);
  const near = verifyOpportunityMath(report([opp({ annualSavings: 40000 })]), { buildRateUsd: RATE });
  assert.equal(near.opportunities[0].annualSavings, 40000);
  assert.equal(near.opportunities[0].annualSavingsConservative, 20000);
});

check('intake hours applied to the flagged opportunity only, labeled from you', () => {
  const r = verifyOpportunityMath(
    report([opp(), opp({ id: 'opp-002', title: 'Weekly report', usesIntakeHours: true, annualSavings: 5000 })]),
    { buildRateUsd: RATE, intakeHoursPerWeek: 6 },
  );
  const flagged = r.opportunities.find((o) => o.id === 'opp-002')!;
  const other = r.opportunities.find((o) => o.id === 'opp-001')!;
  assert.equal(flagged.fteCountAffected, 1);
  assert.equal(flagged.hoursPerMonth, 26); // round(6 * 4.33)
  assert.equal(flagged.annualSavings, Math.round(26 * 45 * 1 * 12 * 0.75));
  assert.equal(flagged.inputSources?.hours, 'from you');
  assert.equal(flagged.inputSources?.rate, 'industry benchmark estimate');
  assert.equal(other.inputSources?.hours, 'industry benchmark estimate');
  assert.equal(other.hoursPerMonth, 96);
  // Their hours replace the model's; runs are derived from them so the PDF line and score agree,
  // and the hours-consistency note never fires on the flagged opportunity.
  const withWorth = verifyOpportunityMath(
    report([opp({ usesIntakeHours: true, worthAutomating: { ...GOOD_WORTH, minutesPerRun: 15, runsPerMonth: 999 } })]),
    { buildRateUsd: RATE, intakeHoursPerWeek: 2 },
  );
  const w = withWorth.opportunities[0];
  assert.equal(w.hoursPerMonth, 9); // round(2 * 4.33)
  assert.equal(w.worthAutomating?.runsPerMonth, 36); // 9 h * 60 / 15 min
  assert.deepEqual(opportunityMathNotes({ ...withWorth, opportunities: [{ ...w, buildHoursLow: 1, buildHoursHigh: 2 }] }), []);
  assert.deepEqual(opportunityMathIssues({ ...r, opportunities: r.opportunities.map((o) => ({ ...o, worthAutomating: GOOD_WORTH, buildHoursLow: 1, buildHoursHigh: 2 })) }, 6)
    .filter((i) => i.includes('usesIntakeHours') || i.includes('hours/week')), []);
});

check('intake hours: none flagged -> gate issue; invalid hours ignored', () => {
  const r = report([opp({ worthAutomating: GOOD_WORTH, buildHoursLow: 8, buildHoursHigh: 20 })]);
  const issues = opportunityMathIssues(r, 6);
  assert.equal(issues.filter((i) => i.includes('6 hours/week')).length, 1);
  assert.equal(opportunityMathIssues(r, undefined).filter((i) => i.includes('hours/week')).length, 0);
  const bad = verifyOpportunityMath(report([opp({ usesIntakeHours: true })]), { buildRateUsd: RATE, intakeHoursPerWeek: 500 });
  assert.equal(bad.opportunities[0].hoursPerMonth, 96);
  assert.equal(bad.opportunities[0].inputSources?.hours, 'industry benchmark estimate');
});

check('worth-automating score thresholds', () => {
  const w = (o: Partial<WorthAutomating>) => computeWorthAutomatingScore({ ...GOOD_WORTH, ...o });
  assert.equal(w({}), 2 + 2 + 1 + 2 + 2);
  assert.equal(w({ minutesPerRun: 5 }) - w({ minutesPerRun: 4.9 }), 1);
  assert.equal(w({ minutesPerRun: 0.5 }) - w({ minutesPerRun: 0.4 }), 1);
  assert.equal(w({ runsPerMonth: 20 }) - w({ runsPerMonth: 19 }), 1);
  assert.equal(w({ runsPerMonth: 5 }) - w({ runsPerMonth: 4 }), 1);
  assert.equal(w({ skillGap: 9, mistakeCost: -3, needsTheirData: 2 }), 2 + 2 + 2 + 0 + 2); // clamped to 0-2
  assert.equal(computeWorthAutomatingScore({ minutesPerRun: 0, runsPerMonth: 0, skillGap: 0, mistakeCost: 0, needsTheirData: 0 }), 0);
  assert.equal(failsWorthAutomating(opp({ worthAutomating: { ...GOOD_WORTH, needsTheirData: 0 } })), true); // score 7 but no data need
  assert.equal(failsWorthAutomating(opp({ worthAutomating: { minutesPerRun: 1, runsPerMonth: 4, skillGap: 1, mistakeCost: 1, needsTheirData: 2 } })), true); // 1+0+1+1+2 = 5
  assert.equal(failsWorthAutomating(opp({ worthAutomating: { minutesPerRun: 1, runsPerMonth: 5, skillGap: 1, mistakeCost: 1, needsTheirData: 2 } })), false); // 6
  assert.equal(failsWorthAutomating(opp()), false); // no facts -> not judged here (gate flags missing)
  const r = verifyOpportunityMath(report([opp({ worthAutomating: GOOD_WORTH })]), { buildRateUsd: RATE });
  assert.equal(r.opportunities[0].worthAutomatingScore, 9);
});

check('gate: unworthy and missing facts retry; inconsistent hours and missing build hours are notes only', () => {
  const unworthy = opp({ title: 'Draft a LinkedIn post', worthAutomating: { ...GOOD_WORTH, needsTheirData: 0 }, buildHoursLow: 1, buildHoursHigh: 2 });
  // 96 h stated; 2 min x 30 runs = 1 h implied -> 96x off
  const inconsistent = opp({ id: 'o2', title: 'Inconsistent one', worthAutomating: { ...GOOD_WORTH, minutesPerRun: 2, runsPerMonth: 30 }, buildHoursLow: 1, buildHoursHigh: 2 });
  const consistent = opp({ id: 'o3', title: 'Fine', worthAutomating: GOOD_WORTH, buildHoursLow: 1, buildHoursHigh: 2 });
  const missing = opp({ id: 'o4', title: 'No facts' });
  const all = report([unworthy, inconsistent, consistent, missing]);
  const issues = opportunityMathIssues(all);
  assert.ok(issues.some((i) => i.includes('"Draft a LinkedIn post"')));
  assert.ok(issues.some((i) => i.includes('missing worthAutomating')));
  assert.ok(!issues.some((i) => i.includes('inconsistent') || i.includes('buildHours')), 'notes must not retry');
  const notes = opportunityMathNotes(all);
  assert.ok(notes.every((n) => n.startsWith('note: ')));
  assert.ok(notes.some((n) => n.includes('"Inconsistent one"') && !n.includes('"Fine"')));
  assert.ok(notes.some((n) => n.includes('missing buildHoursLow')));
  assert.deepEqual(opportunityMathIssues(report([consistent])), []);
  assert.deepEqual(opportunityMathNotes(report([consistent])), []);
});

check('drop unworthy only when 3+ remain', () => {
  const good = (id: string, s: number) => opp({ id, title: id, worthAutomating: GOOD_WORTH, annualSavings: s, hoursPerMonth: s / (45 * 12 * 0.75) });
  const bad = opp({ id: 'bad', title: 'bad', worthAutomating: { ...GOOD_WORTH, needsTheirData: 0 } });
  const four = verifyOpportunityMath(report([good('a', 30000), good('b', 20000), good('c', 10000), bad]), { buildRateUsd: RATE });
  const dropped = dropUnworthyOpportunities(four);
  assert.deepEqual(dropped.dropped, ['bad']);
  assert.equal(dropped.data.opportunities.length, 3);
  assert.equal(dropped.data.executiveSummary.totalAnnualSavings, 60000);
  assert.equal(dropped.data.executiveSummary.totalAnnualSavingsConservative, 30000);
  const three = verifyOpportunityMath(report([good('a', 30000), good('b', 20000), bad]), { buildRateUsd: RATE });
  const kept = dropUnworthyOpportunities(three);
  assert.deepEqual(kept.dropped, []);
  assert.equal(kept.data.opportunities.length, 3);
  // The opportunity carrying their own hours is never dropped.
  const flaggedBad = opp({ id: 'mine', title: 'mine', usesIntakeHours: true, worthAutomating: { ...GOOD_WORTH, needsTheirData: 0 } });
  const withMine = dropUnworthyOpportunities(
    verifyOpportunityMath(report([good('a', 30000), good('b', 20000), good('c', 10000), flaggedBad]), { buildRateUsd: RATE, intakeHoursPerWeek: 3 }),
  );
  assert.deepEqual(withMine.dropped, []);
  // Dropping prunes roadmap items naming it, re-sums the phase, and restates a top opportunity that named it.
  const big = opp({ id: 'big', title: 'Big but generic', worthAutomating: { ...GOOD_WORTH, needsTheirData: 0 }, annualSavings: 90000, hoursPerMonth: 90000 / (45 * 12 * 0.75) });
  const withRoad = verifyOpportunityMath(report([good('a', 30000), good('b', 20000), good('c', 10000), big], {
    implementationRoadmap: {
      phase1: phase([
        { title: 'Big but generic', description: 'x', weeks: 1, estimatedCost: 1, estimatedSavings: 90000, buildHours: 10 },
        { title: 'a', description: 'x', weeks: 1, estimatedCost: 1, estimatedSavings: 30000, buildHours: 5 },
      ], 1),
      phase2: phase([], 15000),
      phase3: phase([], 35000),
    },
  }), { buildRateUsd: RATE });
  withRoad.executiveSummary.topOpportunity = 'Big but generic saves $90K a year.';
  const pruned = dropUnworthyOpportunities(withRoad);
  assert.deepEqual(pruned.dropped, ['Big but generic']);
  assert.deepEqual(pruned.data.implementationRoadmap.phase1.items.map((i) => i.title), ['a']);
  assert.equal(pruned.data.implementationRoadmap.phase1.totalInvestment, 1000);
  assert.equal(pruned.data.implementationRoadmap.phase1.totalSavings, 30000);
  assert.ok(pruned.data.executiveSummary.topOpportunity.startsWith('a:'), pruned.data.executiveSummary.topOpportunity);
  // topOpportunity is always written from the first opportunity's computed numbers, never the model's figure.
  const stale = report([good('x', 30000)]);
  stale.executiveSummary.topOpportunity = 'Something else saves $999,999 a year.';
  const restated = verifyOpportunityMath(stale, { buildRateUsd: RATE });
  assert.equal(restated.executiveSummary.topOpportunity, 'x: about $15K-$30K a year.');
  assert.ok(!pruned.data.executiveSummary.headline.includes('$90K'));
});

check('cost = build hours x rate, roiMonths on conservative, quickWin rule', () => {
  const r = verifyOpportunityMath(report([opp({ buildHoursLow: 20, buildHoursHigh: 8, roiMonths: 99 })]), { buildRateUsd: RATE });
  const o = r.opportunities[0];
  assert.equal(o.buildHoursLow, 8); // swapped into order
  assert.equal(o.buildHoursHigh, 20);
  assert.equal(o.implementationCostLow, 1600);
  assert.equal(o.implementationCostHigh, 4000);
  // 4000 / (19440 / 12) = 2.47 -> 3
  assert.equal(o.roiMonths, 3);
  assert.equal(o.quickWin, true);
  assert.equal(r.executiveSummary.quickWinSavings, 38880);
  const tooBig = verifyOpportunityMath(report([opp({ buildHoursLow: 20, buildHoursHigh: 26 })]), { buildRateUsd: RATE });
  assert.equal(tooBig.opportunities[0].implementationCostHigh, 5200);
  assert.equal(tooBig.opportunities[0].quickWin, false);
  assert.equal(tooBig.executiveSummary.quickWinSavings, 0);
  const slow = verifyOpportunityMath(report([opp({ buildHoursLow: 2, buildHoursHigh: 4, implementationWeeks: 5 })]), { buildRateUsd: RATE });
  assert.equal(slow.opportunities[0].quickWin, false);
  const complex = verifyOpportunityMath(report([opp({ buildHoursLow: 2, buildHoursHigh: 4, complexity: 'medium', quickWin: true })]), { buildRateUsd: RATE });
  assert.equal(complex.opportunities[0].quickWin, false);
  const noWeeks = verifyOpportunityMath(
    report([opp({ buildHoursLow: 2, buildHoursHigh: 4, implementationWeeks: undefined as unknown as number })]),
    { buildRateUsd: RATE },
  );
  assert.equal(noWeeks.opportunities[0].quickWin, false); // missing weeks is not a quick win
  const tiny = verifyOpportunityMath(report([opp({ buildHoursLow: 1, buildHoursHigh: 1 })]), { buildRateUsd: RATE });
  assert.equal(tiny.opportunities[0].roiMonths, 1); // floor of 1 month
});

check('cost: never below the custom-build floor when one is given (2026-11-29)', () => {
  const floored = verifyOpportunityMath(report([opp({ buildHoursLow: 8, buildHoursHigh: 20 })]), { buildRateUsd: RATE, buildFloorUsd: 3000 });
  assert.equal(floored.opportunities[0].implementationCostLow, 3000);
  assert.equal(floored.opportunities[0].implementationCostHigh, 20 * RATE);
  const bothLow = verifyOpportunityMath(report([opp({ buildHoursLow: 2, buildHoursHigh: 4 })]), { buildRateUsd: RATE, buildFloorUsd: 3000 });
  assert.equal(bothLow.opportunities[0].implementationCostHigh, 3000);
});

check('roadmap: item cost = buildHours x rate, phase total = sum; empty phases keep model total', () => {
  const r = verifyOpportunityMath(
    report([opp()], {
      implementationRoadmap: {
        phase1: phase([
          { title: 'a', description: 'a', weeks: 1, estimatedCost: 1, estimatedSavings: 1, buildHours: 10 },
          { title: 'b', description: 'b', weeks: 1, estimatedCost: 1, estimatedSavings: 1, buildHours: 15 },
        ], 99999),
        phase2: phase([], 15000),
        phase3: phase([{ title: 'c', description: 'c', weeks: 1, estimatedCost: 7000, estimatedSavings: 1 }], 7000),
      },
    }),
    { buildRateUsd: RATE },
  );
  const rm = r.implementationRoadmap;
  assert.deepEqual(rm.phase1.items.map((i) => i.estimatedCost), [2000, 3000]);
  assert.equal(rm.phase1.totalInvestment, 5000);
  assert.equal(rm.phase2.totalInvestment, 15000);
  assert.equal(rm.phase3.totalInvestment, 7000); // no buildHours -> stored numbers kept
});

check('old-shape report passes through without throwing and keeps its numbers', () => {
  // Shape stored before 2026-10-18, including the now-deprecated fields.
  const old = {
    ...report([
      opp({ implementationCostLow: 1500, implementationCostHigh: 4000, roiMonths: 1 }),
      opp({ id: 'opp-002', title: 'Two', hoursPerMonth: 20, fteCountAffected: 2, annualSavings: 8100, complexity: 'medium', quickWin: false, implementationCostLow: 6000, implementationCostHigh: 9000, roiMonths: 7 }),
    ], {
      implementationRoadmap: {
        phase1: phase([{ title: 'a', description: 'a', weeks: 2, estimatedCost: 2000, estimatedSavings: 18000 }], 5000),
        phase2: phase([], 15000),
        phase3: phase([], 35000),
      },
    }),
    companySnapshot: { inferredModel: 'x', inferredSize: 'x', keyStrengths: [], keyGaps: [], techStackDetected: [], dataMaturityAssessment: 'x' },
    dashboardRecommendations: [],
    competitiveInsights: [],
    nextSteps: { immediate: ['a'], shortTerm: ['b'], callToAction: 'c' },
  } as AuditReportData;
  const before = JSON.parse(JSON.stringify(old));
  const r = verifyOpportunityMath(old, { buildRateUsd: RATE });
  assert.deepEqual(old, before, 'input must not be mutated');
  const o1 = r.opportunities[0];
  const o2 = r.opportunities[1];
  assert.equal(o1.annualSavings, 38880);
  assert.equal(o1.implementationCostLow, 1500);
  assert.equal(o1.implementationCostHigh, 4000);
  assert.equal(o1.roiMonths, 1);
  assert.equal(o2.annualSavings, 8100);
  assert.equal(o2.implementationCostHigh, 9000);
  assert.equal(o2.roiMonths, 7);
  assert.equal(r.executiveSummary.totalAnnualSavings, 46980);
  assert.equal(r.executiveSummary.quickWinSavings, 38880);
  assert.equal(r.implementationRoadmap.phase1.totalInvestment, 5000);
  assert.equal(r.implementationRoadmap.phase1.items[0].estimatedCost, 2000);
  assert.equal(r.implementationRoadmap.phase3.totalInvestment, 35000);
  // A report with no opportunities array is returned as-is.
  const empty = { ...old, opportunities: undefined } as unknown as AuditReportData;
  assert.equal(verifyOpportunityMath(empty, { buildRateUsd: RATE }), empty);
});

check('em dashes in model text become commas, everywhere in the parsed object', () => {
  assert.equal(stripEmDashes('Low readiness — gaps remain'), 'Low readiness, gaps remain');
  assert.equal(stripEmDashes('a—b'), 'a, b');
  const deep = stripEmDashesDeep({ a: 'x — y', b: ['p — q', 3], c: { d: 'ok' }, n: null });
  assert.deepEqual(deep, { a: 'x, y', b: ['p, q', 3], c: { d: 'ok' }, n: null });
});

check('proposal figures come from the audit: savings range, build hours and totals, matched by title', () => {
  const report = {
    executiveSummary: { totalAnnualSavings: 115057, totalAnnualSavingsConservative: 57529 },
    opportunities: [
      opp({ title: 'Tour follow-up', annualSavings: 35280, annualSavingsConservative: 17640, buildHoursLow: 10, buildHoursHigh: 20 }),
      opp({ title: 'Booking confirmations', annualSavings: 30106, annualSavingsConservative: 15053 }),
    ],
  } as unknown as AuditReportData;
  const content = {
    opportunities: [
      // Model reordered and invented a figure: code must ignore both.
      { title: 'booking confirmations ', currentState: '', proposedApproach: '', estimatedSavings: 999999, timelineWeeks: 2 },
      { title: 'Something renamed', currentState: '', proposedApproach: '', estimatedSavings: 1, timelineWeeks: 3 },
    ],
  } as unknown as ProposalContent;
  attachAuditFigures(content, report);
  assert.equal(content.totalSavingsBest, 115057);
  assert.equal(content.totalSavingsConservative, 57529);
  assert.equal(content.totalOpportunities, 2);
  assert.equal(content.opportunities[0].estimatedSavings, 30106);
  assert.equal(content.opportunities[0].estimatedSavingsConservative, 15053);
  // No title match: falls back to the same position in the top 3.
  assert.equal(content.opportunities[1].estimatedSavings, 30106);
  assert.equal(fmtRange(content.totalSavingsBest!, content.totalSavingsConservative), '$58K-$115K');
  const byTitle = { opportunities: [{ title: 'Tour follow-up', estimatedSavings: 0 }] } as unknown as ProposalContent;
  attachAuditFigures(byTitle, report);
  assert.equal(byTitle.opportunities[0].estimatedSavings, 35280);
  assert.equal(byTitle.opportunities[0].buildHoursLow, 10);
});

check('cost of doing nothing sums the detailed audit opportunities once each, in code', () => {
  const report = {
    opportunities: [
      opp({ title: 'A', hoursPerMonth: 40, annualLaborCost: 24000, annualSavings: 18000, annualSavingsConservative: 9000 }),
      opp({ title: 'B', hoursPerMonth: 20, annualLaborCost: 12000, annualSavings: 6000, annualSavingsConservative: 3000 }),
      opp({ title: 'C', hoursPerMonth: 999, annualLaborCost: 999999, annualSavings: 999999 }),
    ],
  } as unknown as AuditReportData;
  // Two frames: A by title, then position 1 -> B. C is not detailed, so it is not counted.
  const content = { opportunities: [{ title: 'a' }, { title: 'renamed' }] } as unknown as ProposalContent;
  attachAuditFigures(content, report);
  assert.deepEqual(content.costOfDoingNothing, {
    hoursPerMonth: 60, annualLaborCost: 36000, savingsBest: 24000, savingsConservative: 12000,
  });
  assert.equal(fmtRange(content.costOfDoingNothing!.savingsBest, content.costOfDoingNothing!.savingsConservative), '$12K-$24K');

  // Both frames falling back to the same source count it once.
  const dup = { opportunities: [{ title: 'x' }, { title: 'A' }] } as unknown as ProposalContent;
  attachAuditFigures(dup, { opportunities: report.opportunities!.slice(0, 1) } as unknown as AuditReportData);
  assert.equal(dup.costOfDoingNothing!.annualLaborCost, 24000);

  // An older source without a conservative figure: best case only.
  const old = { opportunities: [{ title: 'A' }] } as unknown as ProposalContent;
  attachAuditFigures(old, { opportunities: [opp({ title: 'A', annualSavingsConservative: undefined })] } as unknown as AuditReportData);
  assert.equal(old.costOfDoingNothing!.savingsConservative, undefined);

  // No labor cost: no block at all.
  const none = { opportunities: [{ title: 'A' }] } as unknown as ProposalContent;
  attachAuditFigures(none, { opportunities: [opp({ title: 'A', annualLaborCost: 0 })] } as unknown as AuditReportData);
  assert.equal(none.costOfDoingNothing, undefined);

  // The owner's money-lost figure rides along x12, separate from savings (2026-12-07, B-324).
  const lost = { opportunities: [{ title: 'A' }] } as unknown as ProposalContent;
  attachAuditFigures(lost, { opportunities: report.opportunities!.slice(0, 1), ownerReported: { moneyLostPerMonth: 500 } } as unknown as AuditReportData);
  assert.equal(lost.costOfDoingNothing!.moneyLostAnnual, 6000);
  assert.equal(lost.costOfDoingNothing!.savingsBest, 18000);
  assert.equal('moneyLostAnnual' in content.costOfDoingNothing!, false);
});

check('exact dollar figures are flagged, ranges are not', () => {
  assert.deepEqual(exactDollarFigures('identified $115,057 in savings and $35,280 a year'), ['$115,057', '$35,280']);
  assert.deepEqual(exactDollarFigures('identified $58K-$115K a year, $200/hr'), []);
});

console.log(`PASS check-opportunity-math: ${checks} checks`);
