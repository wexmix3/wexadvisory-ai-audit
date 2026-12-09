import { getSupabase } from '@/lib/supabase';
import { scrapeMultiplePages, consolidateWebContent, websiteReadWarning } from '@/lib/research/firecrawl';
import { gatherCompanySignals, formatSearchResults } from '@/lib/research/tavily';
import { getDomainTraffic } from '@/lib/research/dataforseo';
import {
  detectTechFromContent,
  inferDepartmentsFromJobSignals,
  extractManualProcessSignals,
} from '@/lib/research/tech-detector';
import { classifyBusiness } from '@/lib/ai/classify';
import { synthesizeAudit, scoreAuditQualityLLM } from '@/lib/ai/synthesize';
import { fmtRange } from '@/lib/ai/opportunity-math';
import { getBenchmark, formatBenchmarkForPrompt } from '@/lib/benchmarks/industry-data';
import { computeScores } from '@/lib/scoring/score-engine';
import type { SnapshotIntake } from '@/types/audit';

async function setStatus(auditId: string, status: string, extra?: Record<string, unknown>) {
  await getSupabase()
    .from('audits')
    .update({ status, ...extra })
    .eq('id', auditId);
}

export async function runAuditPipeline(auditId: string, intake: SnapshotIntake) {
  const db = getSupabase();

  try {
    // Phase 1: Research
    await setStatus(auditId, 'researching');

    const domain = intake.companyUrl.replace(/^https?:\/\/(www\.)?/, '').split('/')[0];

    let trafficError: string | null = null;

    const [scrape, signals, traffic] = await Promise.all([
      scrapeMultiplePages(intake.companyUrl),
      gatherCompanySignals(intake.companyName, domain),
      getDomainTraffic(intake.companyUrl).catch((err: unknown) => {
        // Was `.catch(() => null)` — a dead DataForSEO account produced audits
        // with no traffic data and no error anywhere for weeks (2026-09-20).
        // The audit still ships (the lead is worth more than this section) but
        // the failure is logged AND persisted on the row below, never silent.
        trafficError = err instanceof Error ? err.message : String(err);
        console.error(`[audit-pipeline] traffic data unavailable for ${domain}: ${trafficError}`);
        return null;
      }),
    ]);

    const pages = scrape.pages;
    const websiteWarning = websiteReadWarning(scrape);
    const webContent = consolidateWebContent(pages);
    const jobContent = formatSearchResults(signals.jobs);
    const reviewContent = formatSearchResults(signals.reviews);
    const allSignalContent = `${jobContent}\n\n${reviewContent}`;

    const techSignals = detectTechFromContent(webContent + allSignalContent);
    const inferredDepartments = inferDepartmentsFromJobSignals(jobContent);
    const manualProcessSignals = extractManualProcessSignals(
      jobContent + webContent + ' ' + intake.biggestChallenge
    );

    await db.from('audits').update({
      web_content: pages,
      search_results: [...signals.jobs, ...signals.reviews, ...signals.news],
      tech_signals: techSignals,
      job_signals: inferredDepartments,
      // Record the vendor failure in place of the data, so a thin audit is
      // explainable after the fact instead of looking like a quiet domain.
      traffic_data:
        traffic ?? (trafficError ? { error: trafficError, failed_at: new Date().toISOString() } : null),
    }).eq('id', auditId);

    // Phase 2: Classify
    await setStatus(auditId, 'analyzing');

    const classification = await classifyBusiness({
      webContent,
      jobSignals: allSignalContent,
      techSignals,
      intake: {
        companyName: intake.companyName,
        industry: intake.industry,
        employeeRange: intake.employeeRange,
      },
    });

    await db.from('audits').update({
      business_classification: classification,
      industry: classification.businessModel,
    }).eq('id', auditId);

    // Phase 3: Synthesize
    await setStatus(auditId, 'generating');

    const benchmark = getBenchmark(intake.industry || classification.businessModel);
    const benchmarkContext = formatBenchmarkForPrompt(benchmark);

    const trafficSummary = traffic
      ? `Monthly organic traffic: ~${traffic.monthlyTraffic?.toLocaleString() ?? 'unknown'} visits, ${traffic.organicKeywords?.toLocaleString() ?? 'unknown'} keywords ranked`
      : '';

    const { data: reportData, qualityRetryUsed, preRetryIssues, finalIssues, finalNotes, droppedOpportunities } = await synthesizeAudit({
      intake,
      classification,
      webContent,
      jobSignals: allSignalContent,
      manualProcessSignals,
      techSignalsDetected: techSignals,
      trafficSummary,
      benchmarkContext,
    });

    // Evaluate quality in parallel — never throws, never blocks audit delivery
    const [llmQualityResult] = await Promise.allSettled([
      scoreAuditQualityLLM(reportData, intake.companyName),
    ]);
    // Gate result on the delivered report, computed once inside synthesizeAudit.
    // Notes ride along for the record and the admin email but do not fail the gate.
    const gateResult = { passed: finalIssues.length === 0, issues: [...finalIssues, ...finalNotes] };
    const llmQuality = llmQualityResult.status === 'fulfilled' ? llmQualityResult.value : null;

    const evalQuality = {
      scored_at: new Date().toISOString(),
      gate_passed: gateResult.passed,
      gate_issues: gateResult.issues,
      llm_score: llmQuality?.score ?? null,
      llm_reasoning: llmQuality?.reasoning ?? null,
      opportunity_count: reportData.opportunities?.length ?? 0,
      total_annual_savings: reportData.executiveSummary?.totalAnnualSavings ?? 0,
      has_quick_wins: (reportData.opportunities ?? []).some(o => o.quickWin),
      quality_retry_used: qualityRetryUsed,
      pre_retry_issues: preRetryIssues,
      dropped_opportunities: droppedOpportunities,
      // Firecrawl errors (not missing pages); empty array = website read fine.
      scrape_failures: scrape.failures,
    };

    // Override Claude's scores with the deterministic score engine for consistency
    const deterministicScores = computeScores({
      classification,
      benchmark,
      techSignalsDetected: techSignals,
      manualProcessSignals,
      employeeRange: intake.employeeRange,
      hasTrafficData: !!traffic,
    });
    reportData.scores = deterministicScores;

    // Surface the dollar opportunity directly on the score card so it can't read as
    // contradicting a moderate/low percentile score — the score reflects relative
    // automation maturity vs. peers, not the absolute dollar ceiling.
    const totalSavings = reportData.executiveSummary?.totalAnnualSavings ?? 0;
    if (totalSavings > 0) {
      reportData.scores.automationOpportunity.topFactors.push(
        `Identified ${fmtRange(totalSavings, reportData.executiveSummary?.totalAnnualSavingsConservative)}/year in automatable opportunity regardless of relative score`
      );
    }

    // The owner's own money-lost figure rides along as theirs, never mixed into
    // the computed savings (2026-12-07, x-bookmarks B-324).
    if (intake.moneyLostPerMonth) {
      reportData.ownerReported = { moneyLostPerMonth: intake.moneyLostPerMonth };
    }

    // Store results
    await db.from('audits').update({
      scores: reportData.scores,
      opportunities: reportData.opportunities,
      report_data: reportData,
      eval_quality: evalQuality,
      status: 'generating', // still generating PDF
    }).eq('id', auditId);

    return { reportData, classification, benchmark, gateIssues: gateResult.issues, droppedOpportunities, websiteWarning };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await setStatus(auditId, 'failed', { error_message: msg });
    throw err;
  }
}
