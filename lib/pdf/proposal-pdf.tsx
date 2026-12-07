import React from 'react';
import {
  Document,
  Page,
  Text,
  View,
  Image,
  StyleSheet,
  renderToBuffer,
} from '@react-pdf/renderer';
import { WEX_MARK_ON_DARK } from './brand-mark';
import type { ProposalContent } from '@/types/audit';
import {
  CUSTOM_BUILD_FROM_USD,
  CUSTOM_BUILD_TERMS,
  TEAM_HANDOFF,
  BEFORE_GO_LIVE,
  fixedPriceRange,
  fmtUsd,
} from '@/lib/proposal/terms';
import { fmtRange, fmtShort } from '@/lib/ai/opportunity-math';

// All strings must use ASCII only -- Helvetica does not support non-ASCII glyphs.
// Use -> instead of ->, * instead of bullets, etc.

const NAVY  = '#0A1628';
const GOLD  = '#C8A84B';
const LGRAY = '#F1F5F9';
const MGRAY = '#94A3B8';
const DGRAY = '#475569';
const WHITE = '#FFFFFF';
const GREEN = '#16A34A';

const s = StyleSheet.create({
  page:     { backgroundColor: WHITE, fontFamily: 'Helvetica', paddingBottom: 48 },
  cover:    { backgroundColor: NAVY, fontFamily: 'Helvetica' },

  // Cover
  coverBody:    { padding: '56 48 40 48', flex: 1 },
  coverEyebrow: { color: GOLD, fontSize: 8, letterSpacing: 2, marginBottom: 32 },
  coverType:    { color: MGRAY, fontSize: 10, letterSpacing: 1, marginBottom: 8 },
  coverTitle:   { color: WHITE, fontSize: 28, fontFamily: 'Helvetica-Bold', marginBottom: 6 },
  coverCompany: { color: GOLD, fontSize: 20, fontFamily: 'Helvetica-Bold', marginBottom: 4 },
  coverUrl:     { color: MGRAY, fontSize: 9, marginBottom: 40 },

  coverSavingsBox:   { backgroundColor: 'rgba(200,168,75,0.10)', borderRadius: 6, padding: '18 20', marginBottom: 20, borderLeftWidth: 3, borderLeftColor: GOLD },
  coverSavingsLabel: { color: MGRAY, fontSize: 8, letterSpacing: 1.5, marginBottom: 4 },
  coverSavingsNum:   { color: GOLD, fontSize: 44, fontFamily: 'Helvetica-Bold', marginBottom: 4 },
  coverSummary:      { color: WHITE, fontSize: 11, lineHeight: 1.6 },

  coverMeta:     { marginTop: 32 },
  coverMetaRow:  { flexDirection: 'row', marginBottom: 6 },
  coverMetaKey:  { color: MGRAY, fontSize: 9, width: 100 },
  coverMetaVal:  { color: WHITE, fontSize: 9 },

  coverFooter:    { borderTopWidth: 1, borderTopColor: '#273242' /* white ~12% over NAVY; rgba borders render green in react-pdf */, padding: '14 48', flexDirection: 'row', justifyContent: 'space-between' },
  coverFooterTxt: { color: MGRAY, fontSize: 8 },

  // Shared layout
  sec:     { padding: '32 44 0 44' },
  secLast: { padding: '28 44 36 44' },
  eyebrow: { color: GOLD, fontSize: 8, letterSpacing: 2, marginBottom: 6 },
  heading: { color: NAVY, fontSize: 16, fontFamily: 'Helvetica-Bold', marginBottom: 16 },
  divider: { height: 1, backgroundColor: LGRAY, margin: '20 44' },
  body:    { color: DGRAY, fontSize: 10, lineHeight: 1.7 },

  // Footer
  footer:     { position: 'absolute', bottom: 16, left: 44, right: 44, flexDirection: 'row', justifyContent: 'space-between' },
  footerTxt:  { color: MGRAY, fontSize: 8 },

  // Exec summary
  summaryBox: { backgroundColor: LGRAY, borderRadius: 6, padding: '16 20', marginBottom: 8 },

  // Opportunity cards
  oppCard:       { borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 6, marginBottom: 14, overflow: 'hidden' },
  oppHeader:     { backgroundColor: NAVY, padding: '10 16', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  oppHeaderLeft: { flex: 1, paddingRight: 16 }, // a long title wraps instead of running into the savings figure
  oppNum:        { color: GOLD, fontSize: 8, letterSpacing: 1.5, marginBottom: 2 },
  oppTitle:      { color: WHITE, fontSize: 11, fontFamily: 'Helvetica-Bold' },
  oppSavings:    { color: GREEN, fontSize: 13, fontFamily: 'Helvetica-Bold' },
  oppBody:       { padding: '12 16' },
  oppLabel:      { color: GOLD, fontSize: 7.5, letterSpacing: 1, marginBottom: 3, marginTop: 8 },
  oppText:       { color: DGRAY, fontSize: 9.5, lineHeight: 1.6 },
  oppMeta:       { flexDirection: 'row', flexWrap: 'wrap', marginTop: 10, gap: 16 },
  oppMetaItem:   { flexDirection: 'row', alignItems: 'center', gap: 4 },
  oppMetaKey:    { color: MGRAY, fontSize: 8.5 },
  oppMetaVal:    { color: NAVY, fontSize: 8.5, fontFamily: 'Helvetica-Bold' },

  // Engagement section
  // Four boxes across the 524pt content width: 4 x ~118pt + 3 x 10pt gaps.
  engRow:     { flexDirection: 'row', marginBottom: 10, gap: 10 },
  engBox:     { flex: 1, backgroundColor: LGRAY, borderRadius: 6, padding: '12 12' },
  engLabel:   { color: GOLD, fontSize: 7.5, letterSpacing: 1, marginBottom: 4 },
  engValue:   { color: NAVY, fontSize: 15, fontFamily: 'Helvetica-Bold', marginBottom: 2 },
  engSub:     { color: DGRAY, fontSize: 8.5, lineHeight: 1.4 },
  scopeItem:  { flexDirection: 'row', marginBottom: 5 },
  scopeBullet:{ color: GOLD, fontSize: 10, marginRight: 6, marginTop: 1 },
  scopeText:  { color: DGRAY, fontSize: 10, flex: 1, lineHeight: 1.5 },
  timelineBox:{ backgroundColor: LGRAY, borderRadius: 6, padding: '12 16', marginTop: 10 },
  planBox:    { borderLeftWidth: 3, borderLeftColor: GOLD, paddingLeft: 12, marginTop: 14 },

  // CTA
  ctaBox:  { backgroundColor: NAVY, borderRadius: 6, padding: '20 24', marginTop: 8 },
  ctaHead: { color: GOLD, fontSize: 8, letterSpacing: 1.5, marginBottom: 6 },
  ctaText: { color: WHITE, fontSize: 11, lineHeight: 1.6, marginBottom: 12 },
  ctaLink: { color: GOLD, fontSize: 10, fontFamily: 'Helvetica-Bold' },
  ctaSig:  { color: MGRAY, fontSize: 9, marginTop: 14, lineHeight: 1.5 },

  // Cost of doing nothing (exec summary page)
  nothingBottom: { backgroundColor: NAVY, borderRadius: 6, padding: '10 14' },
  nothingText:   { color: WHITE, fontSize: 10, lineHeight: 1.5 },
  nothingNum:    { color: GOLD, fontFamily: 'Helvetica-Bold' },
});

// Every figure here was computed in code from the audit (attachAuditFigures),
// never written by the model. Older proposals without it render nothing.
function CostOfDoingNothing({ content }: { content: ProposalContent }) {
  const c = content.costOfDoingNothing;
  if (!c) return null;
  const leftOnTable = fmtRange(c.savingsBest, c.savingsConservative);
  return (
    <View style={{ marginTop: 18 }} wrap={false}>
      <Text style={s.eyebrow}>WHAT STAYING PUT COSTS</Text>
      <View style={s.engRow}>
        <View style={s.engBox}>
          <Text style={s.engLabel}>MANUAL HOURS A MONTH</Text>
          <Text style={s.engValue}>{c.hoursPerMonth.toLocaleString('en-US')}</Text>
          <Text style={s.engSub}>today, on the work in this proposal</Text>
        </View>
        <View style={s.engBox}>
          <Text style={s.engLabel}>WHAT THOSE HOURS COST</Text>
          <Text style={s.engValue}>{fmtShort(c.annualLaborCost)}/yr</Text>
          <Text style={s.engSub}>at the loaded hourly rates in your audit</Text>
        </View>
        <View style={s.engBox}>
          <Text style={s.engLabel}>LEFT ON THE TABLE</Text>
          <Text style={s.engValue}>{leftOnTable}/yr</Text>
          <Text style={s.engSub}>the share automation can take back</Text>
        </View>
      </View>
      <View style={s.nothingBottom}>
        <Text style={s.nothingText}>
          Every year this work stays manual costs about <Text style={s.nothingNum}>{fmtShort(c.annualLaborCost)}</Text> in
          staff time. Automation can take back about <Text style={s.nothingNum}>{leftOnTable}</Text> of that.
        </Text>
      </View>
    </View>
  );
}

// "about $3,000 to $4,000 (12 to 20 hours of build), quoted as one fixed price before work starts".
// Small builds sit on the floor at both ends: "about $3,000 (5 to 10 hours of build), ..."
function fixedPriceLabel(hoursLow: number, hoursHigh: number): string {
  const [low, high] = fixedPriceRange(hoursLow, hoursHigh);
  if (low === high) {
    return `about ${fmtUsd(low)} (${hoursLow} to ${hoursHigh} hours of build), quoted as one fixed price before work starts`;
  }
  return `about ${fmtUsd(low)} to ${fmtUsd(high)} (${hoursLow} to ${hoursHigh} hours of build), quoted as one fixed price before work starts`;
}

function Footer({ companyName, page }: { companyName: string; page: string }) {
  return (
    <View style={s.footer} fixed>
      <Text style={s.footerTxt}>Wex Advisory | Confidential Proposal | {companyName}</Text>
      <Text style={s.footerTxt}>{page}</Text>
    </View>
  );
}

function CoverPage({ content }: { content: ProposalContent }) {
  // Whole-audit range set in code (attachAuditFigures), so the cover matches the
  // audit report. Older proposals without it fall back to the top-3 sum.
  const savingsStr = typeof content.totalSavingsBest === 'number'
    ? fmtRange(content.totalSavingsBest, content.totalSavingsConservative)
    : fmtRange(content.opportunities.reduce((sum, o) => sum + o.estimatedSavings, 0));

  return (
    <Page size="LETTER" style={s.cover}>
      <View style={s.coverBody}>
        <Image src={WEX_MARK_ON_DARK} style={{ width: 34, height: 34, marginBottom: 16 }} />
        <Text style={s.coverEyebrow}>WEX ADVISORY</Text>
        <Text style={s.coverType}>CONSULTING PROPOSAL</Text>
        <Text style={s.coverTitle}>AI Automation{'\n'}Engagement</Text>
        <Text style={s.coverCompany}>{content.companyName}</Text>
        <Text style={s.coverUrl}>{content.companyUrl}</Text>

        <View style={s.coverSavingsBox}>
          <Text style={s.coverSavingsLabel}>IDENTIFIED ANNUAL SAVINGS</Text>
          <Text style={s.coverSavingsNum}>{savingsStr}</Text>
          <Text style={s.coverSummary}>{content.executiveSummary}</Text>
        </View>

        <View style={s.coverMeta}>
          <View style={s.coverMetaRow}>
            <Text style={s.coverMetaKey}>Prepared for</Text>
            <Text style={s.coverMetaVal}>{content.contactFirstName}, {content.companyName}</Text>
          </View>
          <View style={s.coverMetaRow}>
            <Text style={s.coverMetaKey}>Prepared by</Text>
            <Text style={s.coverMetaVal}>Max Wexley, Wex Advisory</Text>
          </View>
          <View style={s.coverMetaRow}>
            <Text style={s.coverMetaKey}>Date</Text>
            <Text style={s.coverMetaVal}>{content.preparedDate}</Text>
          </View>
          <View style={s.coverMetaRow}>
            <Text style={s.coverMetaKey}>Opportunities</Text>
            <Text style={s.coverMetaVal}>
              {typeof content.totalOpportunities === 'number' && content.totalOpportunities > content.opportunities.length
                ? `${content.totalOpportunities} identified, top ${content.opportunities.length} detailed here`
                : `${content.opportunities.length} identified`}
            </Text>
          </View>
        </View>
      </View>
      <View style={s.coverFooter}>
        <Text style={s.coverFooterTxt}>Confidential. Prepared exclusively for {content.companyName}</Text>
        <Text style={s.coverFooterTxt}>wexadvisory.com</Text>
      </View>
    </Page>
  );
}

function ExecutiveSummaryPage({ content }: { content: ProposalContent }) {
  return (
    <Page size="LETTER" style={s.page}>
      <View style={s.sec}>
        <Text style={s.eyebrow}>SECTION 01</Text>
        <Text style={s.heading}>Executive Summary</Text>
        <View style={s.summaryBox}>
          <Text style={s.body}>{content.executiveSummary}</Text>
        </View>
        <CostOfDoingNothing content={content} />
        <Text style={[s.body, { marginTop: 14 }]}>
          This proposal outlines a phased engagement to implement the {content.opportunities.length} highest-impact
          automation opportunities identified in your AI Opportunity Audit. Each opportunity has been
          scoped for implementation feasibility, cost-effectiveness, and measurable ROI within a 90-day
          window.
        </Text>
        <Text style={[s.body, { marginTop: 12 }]}>
          Wex Advisory will serve as your dedicated implementation partner, handling tool selection,
          workflow design, build, and testing. The build is one fixed price, and upkeep after launch is quoted with it.
        </Text>
      </View>
      <Footer companyName={content.companyName} page="2" />
    </Page>
  );
}

function OpportunitiesPage({ content }: { content: ProposalContent }) {
  return (
    <Page size="LETTER" style={s.page}>
      <View style={s.sec}>
        <Text style={s.eyebrow}>SECTION 02</Text>
        <Text style={s.heading}>Priority Opportunities</Text>
        {content.opportunities.map((opp, i) => (
          <View key={i} style={s.oppCard} wrap={false}>
            <View style={s.oppHeader}>
              <View style={s.oppHeaderLeft}>
                <Text style={s.oppNum}>OPPORTUNITY {String(i + 1).padStart(2, '0')}</Text>
                <Text style={s.oppTitle}>{opp.title}</Text>
              </View>
              <Text style={s.oppSavings}>
                {fmtRange(opp.estimatedSavings, opp.estimatedSavingsConservative)}/yr
              </Text>
            </View>
            <View style={s.oppBody}>
              <Text style={s.oppLabel}>CURRENT STATE</Text>
              <Text style={s.oppText}>{opp.currentState}</Text>
              <Text style={s.oppLabel}>PROPOSED APPROACH</Text>
              <Text style={s.oppText}>{opp.proposedApproach}</Text>
              <View style={s.oppMeta}>
                <View style={s.oppMetaItem}>
                  <Text style={s.oppMetaKey}>Timeline:</Text>
                  <Text style={s.oppMetaVal}>{opp.timelineWeeks} weeks</Text>
                </View>
                <View style={s.oppMetaItem}>
                  <Text style={s.oppMetaKey}>Annual savings:</Text>
                  <Text style={s.oppMetaVal}>{fmtRange(opp.estimatedSavings, opp.estimatedSavingsConservative)}</Text>
                </View>
                {typeof opp.buildHoursLow === 'number' && typeof opp.buildHoursHigh === 'number' && (
                  <View style={s.oppMetaItem}>
                    <Text style={s.oppMetaKey}>Estimated fixed price:</Text>
                    <Text style={s.oppMetaVal}>{fixedPriceLabel(opp.buildHoursLow, opp.buildHoursHigh)}</Text>
                  </View>
                )}
              </View>
            </View>
          </View>
        ))}
      </View>
      <Footer companyName={content.companyName} page="3" />
    </Page>
  );
}

function EngagementPage({ content }: { content: ProposalContent }) {
  const scopeLines = content.engagementScope.split('\n').filter(Boolean);
  return (
    <Page size="LETTER" style={s.page}>
      <View style={s.sec}>
        <Text style={s.eyebrow}>SECTION 03</Text>
        <Text style={s.heading}>Proposed Engagement</Text>

        <View style={s.engRow}>
          <View style={s.engBox}>
            <Text style={s.engLabel}>FIXED PRICE</Text>
            <Text style={s.engValue}>From {fmtUsd(CUSTOM_BUILD_FROM_USD)}</Text>
            <Text style={s.engSub}>quoted before work starts</Text>
          </View>
          <View style={s.engBox}>
            <Text style={s.engLabel}>PAYMENT</Text>
            <Text style={s.engValue}>50 / 50</Text>
            <Text style={s.engSub}>half to start, half at go-live</Text>
          </View>
          <View style={s.engBox}>
            <Text style={s.engLabel}>UPKEEP</Text>
            <Text style={s.engValue}>Quoted</Text>
            <Text style={s.engSub}>with the build, in writing</Text>
          </View>
          <View style={s.engBox}>
            <Text style={s.engLabel}>TEAM HANDOFF</Text>
            <Text style={s.engValue}>Included</Text>
            <Text style={s.engSub}>recorded walkthrough + guide</Text>
          </View>
        </View>

        <Text style={[s.eyebrow, { marginTop: 16, marginBottom: 8 }]}>SCOPE OF WORK (PHASE 1)</Text>
        {scopeLines.map((line, i) => (
          <View key={i} style={s.scopeItem}>
            <Text style={s.scopeBullet}>*</Text>
            <Text style={s.scopeText}>{line.replace(/^[\-\*\+•–—]\s*/, '')}</Text>
          </View>
        ))}

        <View style={s.timelineBox}>
          <Text style={[s.eyebrow, { marginBottom: 6 }]}>TIMELINE</Text>
          <Text style={s.body}>{content.engagementTimeline}</Text>
        </View>

        <View style={s.planBox}>
          <Text style={[s.eyebrow, { marginBottom: 4 }]}>AFTER LAUNCH</Text>
          <Text style={s.body}>{content.ongoingSupportDescription}</Text>
          <Text style={[s.body, { marginTop: 6 }]}>{CUSTOM_BUILD_TERMS}</Text>
        </View>

        <View style={s.planBox}>
          <Text style={[s.eyebrow, { marginBottom: 4 }]}>TEAM HANDOFF (INCLUDED)</Text>
          <Text style={s.body}>{TEAM_HANDOFF}</Text>
        </View>

        <View style={s.planBox}>
          <Text style={[s.eyebrow, { marginBottom: 4 }]}>BEFORE YOU RELY ON IT</Text>
          <Text style={s.body}>{BEFORE_GO_LIVE}</Text>
        </View>
      </View>
      <Footer companyName={content.companyName} page="4" />
    </Page>
  );
}

function NextStepsPage({ content }: { content: ProposalContent }) {
  return (
    <Page size="LETTER" style={s.page}>
      <View style={s.secLast}>
        <Text style={s.eyebrow}>SECTION 04</Text>
        <Text style={s.heading}>Next Steps</Text>
        <Text style={s.body}>
          To move forward, schedule a 30-minute strategy call. We will confirm scope, answer any
          questions, and define the implementation start date. There is no obligation.
        </Text>
        <View style={[s.ctaBox, { marginTop: 20 }]}>
          <Text style={s.ctaHead}>SCHEDULE A FREE STRATEGY CALL</Text>
          <Text style={s.ctaText}>{content.nextStep}</Text>
          <Text style={s.ctaLink}>calendly.com/maxwexley-wexadvisory/30min</Text>
          <Text style={s.ctaSig}>
            Max Wexley{'\n'}
            Wex Advisory{'\n'}
            maxwexley@wexadvisory.com{'\n'}
            wexadvisory.com
          </Text>
        </View>
      </View>
      <Footer companyName={content.companyName} page="5" />
    </Page>
  );
}

export async function generateProposalPDF(content: ProposalContent): Promise<Buffer> {
  const doc = (
    <Document>
      <CoverPage content={content} />
      <ExecutiveSummaryPage content={content} />
      <OpportunitiesPage content={content} />
      <EngagementPage content={content} />
      <NextStepsPage content={content} />
    </Document>
  );
  return renderToBuffer(doc);
}
