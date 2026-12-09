import Anthropic from '@anthropic-ai/sdk';
import type { AuditReportData, SnapshotIntake, ProposalContent, DecompressedProblem } from '@/types/audit';
import {
  TEAM_HANDOFF,
  BEFORE_GO_LIVE,
  assertProposalTerms,
} from '@/lib/proposal/terms';
import { attachAuditFigures, exactDollarFigures, fmtRange, replaceMoney } from '@/lib/ai/opportunity-math';
import { stripEmDashesDeep } from '@/lib/ai/plain-text';

let client: Anthropic | null = null;

function getClient(): Anthropic {
  if (!client) {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not set');
    client = new Anthropic({ apiKey });
  }
  return client;
}

export const SYSTEM_PROMPT = `You are a senior consultant at Wex Advisory, a boutique AI consulting firm. You write concise, formal consulting proposals for small to mid-market businesses. Your tone is direct, professional, and confident: never generic, never padded.

You will receive a completed AI opportunity audit for a company and produce a structured proposal JSON.

RULES:
1. Reference the company by name throughout: never say "your company" generically
2. The executiveSummary must reference their specific top opportunity and its savings range
3. Each opportunity's proposedApproach must name the specific tools already identified in the audit
4. engagementScope must describe concrete deliverables (e.g., "Build and deploy a Make.com automation for X"), not vague scope
5. Keep every string field concise: no paragraph over 4 sentences
6. emailBody must be 3-4 short paragraphs: (1) what we found, (2) what we propose, (3) CTA. Formal but human.
7. emailSubject must be specific: reference company name and the SAVINGS RANGE given below
8. Quote savings only as the ranges written below (conservative to best case), copied as written, e.g. "$29K-$59K". Never quote a single figure, and never add up, re-estimate or round them yourself.
9. Quote only the terms under ENGAGEMENT TERMS.
10. The build terms and team handoff under ENGAGEMENT TERMS are printed in the proposal PDF as written. Do not restate or extend them; in the emailBody, one sentence saying the price is set on a 30-minute call with their numbers and one saying a recorded team walkthrough is included are enough.
11. Never state a price, cost, investment, fee or payback period for Wex Advisory's work anywhere. The price is set on the call. Tool prices from the audit (e.g. "Zapier, $20/month") may still be named.
12. If MONEY LOST A MONTH is given, it is their own guess: you may mention it once as theirs ("you estimated about $X a month"), never add it to the savings ranges.

Output ONLY valid JSON: no markdown, no preamble:

{
  "contactFirstName": "string: first name only",
  "companyName": "string",
  "companyUrl": "string",
  "preparedDate": "string: formatted as Month DD, YYYY",
  "executiveSummary": "string: 2-3 sentences: what we found, the total SAVINGS RANGE, why now",
  "opportunities": [
    {
      "title": "string: exact opportunity title from audit",
      "currentState": "string: 1-2 sentences describing the current manual process",
      "proposedApproach": "string: 1-2 sentences naming the specific tools and what we would build",
      "timelineWeeks": 0
    }
  ],
  "engagementScope": "string: bullet-point style description of concrete deliverables for Phase 1 (quick wins). Use \\n to separate items.",
  "engagementTimeline": "string: e.g. 'Phase 1 (Weeks 1-4): Quick wins implementation. Phase 2 (Weeks 5-16): Foundation build. After launch: upkeep.'",
  "ongoingSupportDescription": "string: 1-2 sentences on what upkeep would cover for this company after launch",
  "nextStep": "string: specific CTA sentence pointing to the Calendly link",
  "emailSubject": "string: specific subject line referencing company and the SAVINGS RANGE",
  "emailBody": "string: 3-4 paragraph email body. Use \\n\\n between paragraphs. Formal consulting tone. Sign off as Max Wexley, Wex Advisory."
}`;

export function buildUserMessage(
  intake: SnapshotIntake,
  reportData: AuditReportData,
  trafficSummary: string,
  preparedDate: string,
  decompressed?: DecompressedProblem | null,
  industryContext?: string | null,
): string {
  const top3 = reportData.opportunities
    .slice(0, 3)
    .map((o, i) =>
      `Opportunity ${i + 1}: ${o.title}
  Department: ${o.department}
  Current process: ${o.workflowDescription}
  Automation: ${o.opportunityDescription}
  Tools: ${o.recommendedTools.map((t) => `${t.name} (${t.pricing})`).join(', ')}
  Annual savings (conservative to best case): ${fmtRange(o.annualSavings, o.annualSavingsConservative)}
  Timeline: ${o.implementationWeeks} weeks
  Quick win: ${o.quickWin}`
    )
    .join('\n\n');

  const problemContext = decompressed
    ? `PROBLEM ANALYSIS (use this to frame the proposal — address the real problem, not just the stated challenge):
Real problem: ${decompressed.realProblem}
Key assumptions to validate: ${decompressed.keyAssumptions.join(' / ')}
Proposal opening framing: ${decompressed.proposalFraming}

`
    : '';

  const industryBlock = industryContext
    ? `INDUSTRY CONTEXT (use to strengthen urgency framing in the executiveSummary or emailBody; quote a figure only with its source named beside it, and add no industry figures of your own):
${industryContext}

`
    : '';

  return `PREPARED DATE: ${preparedDate}

${problemContext}${industryBlock}COMPANY: ${intake.companyName}
URL: ${intake.companyUrl}
CONTACT NAME: ${intake.contactName}
INDUSTRY: ${intake.industry}
TEAM SIZE: ${intake.employeeRange} employees
WHAT THEY WOULD NEVER DO AGAIN: "${intake.biggestChallenge}"
${intake.hoursPerWeek ? `HOURS PER WEEK ON IT (their number): ${intake.hoursPerWeek}\n` : ''}${intake.moneyLostPerMonth ? `MONEY LOST A MONTH TO MISTAKES, MISSED CHARGES OR LATE PAYMENTS (their number, a guess): $${intake.moneyLostPerMonth.toLocaleString('en-US')}\n` : ''}
AUDIT EXECUTIVE SUMMARY:
- Headline: ${reportData.executiveSummary.headline}
- SAVINGS RANGE (conservative to best case): ${fmtRange(reportData.executiveSummary.totalAnnualSavings, reportData.executiveSummary.totalAnnualSavingsConservative)}
- Top opportunity: ${reportData.executiveSummary.topOpportunity}
- Urgency: ${reportData.executiveSummary.urgencyNote}

${trafficSummary ? `TRAFFIC DATA: ${trafficSummary}` : ''}

TOP 3 OPPORTUNITIES (ranked by annual savings):
${top3}

ENGAGEMENT TERMS:
- Custom build: one fixed price, agreed on a 30-minute call with their numbers before work starts; half to start, half at go-live; upkeep after launch quoted with the build; never hourly. There is no free trial. This proposal states no price, cost, investment or payback for our work.
- Team handoff, included with every build: ${TEAM_HANDOFF}
- Before go-live (printed verbatim in the PDF; do not restate it at length or promise anything beyond it): ${BEFORE_GO_LIVE}
- Calendly link: https://calendly.com/maxwexley-wexadvisory/30min

Generate the proposal JSON. Be specific to ${intake.companyName} — reference their actual processes and tools, not generic descriptions.`;
}

export async function generateProposalContent(
  intake: SnapshotIntake,
  reportData: AuditReportData,
  trafficSummary: string,
  decompressed?: DecompressedProblem | null,
  industryContext?: string | null,
): Promise<{ content: ProposalContent; inputTokens: number; outputTokens: number }> {
  const preparedDate = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: '2-digit',
  });

  // Trimmed: the Vercel value carries a trailing newline, and the API 404s on
  // "claude-opus-4-8\n" (every production proposal failed this way once the
  // after() freeze was fixed on 2026-10-19). Same fix as AUDIT_MODEL in synthesize.ts.
  const model = (process.env.PROPOSAL_MODEL ?? 'claude-opus-4-8').trim();
  console.log(`[proposal] using model: ${model}`);

  const message = await getClient().messages.create({
    model,
    max_tokens: 4096,
    system: SYSTEM_PROMPT,
    messages: [{
      role: 'user',
      content: buildUserMessage(intake, reportData, trafficSummary, preparedDate, decompressed, industryContext),
    }],
  });

  const raw = message.content[0].type === 'text' ? message.content[0].text : '';
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('Proposal generation returned no JSON');

  const content: ProposalContent = stripEmDashesDeep(JSON.parse(match[0]));
  // The subject's dollar figure is set in code: the range when the audit has one.
  if (typeof content.emailSubject === 'string') {
    content.emailSubject = replaceMoney(
      content.emailSubject,
      fmtRange(reportData.executiveSummary.totalAnnualSavings, reportData.executiveSummary.totalAnnualSavingsConservative),
    );
  }
  assertProposalTerms(content);
  attachAuditFigures(content, reportData);
  // Log-only: the email body is model text; an unrounded figure means it
  // quoted a single number instead of a range (2026-10-19 draft said "$115,057").
  const exact = exactDollarFigures(content.emailBody);
  if (exact.length > 0) {
    console.warn(`[proposal] note: emailBody quotes single figures ${exact.join(', ')} instead of ranges`);
  }
  return {
    content,
    inputTokens: message.usage.input_tokens,
    outputTokens: message.usage.output_tokens,
  };
}
