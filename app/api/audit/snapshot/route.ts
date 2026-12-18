import { NextRequest, NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import type { SnapshotIntake } from '@/types/audit';
import { checkIntakeShape } from '@/lib/intake/shape';
import { checkIntakeDns } from '@/lib/intake/dns-check';
import { firstNameOf, isOptedIn, requestNewsletterSignup } from '@/lib/newsletter/subscribe';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// Optional intake answer. Anything that is not a plausible weekly figure
// (0 < h <= 168) is dropped rather than rejected: the field is optional.
function parseHoursPerWeek(v: unknown): number | undefined {
  if (typeof v !== 'number' && typeof v !== 'string') return undefined;
  if (typeof v === 'string' && v.trim() === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 && n <= 168 ? n : undefined;
}

// Optional intake answer, dollars a month. Strips "$" and commas; anything
// implausible is dropped, not rejected (2026-12-07, x-bookmarks B-324).
function parseMoneyLostPerMonth(v: unknown): number | undefined {
  if (typeof v !== 'number' && typeof v !== 'string') return undefined;
  const s = typeof v === 'string' ? v.replace(/[$,\s]/g, '') : v;
  if (s === '') return undefined;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 && n <= 10_000_000 ? Math.round(n) : undefined;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const intake: SnapshotIntake = {
      companyUrl: (body.companyUrl || '').trim().replace(/\/$/, ''),
      companyName: (body.companyName || '').trim(),
      industry: (body.industry || '').trim(),
      employeeRange: body.employeeRange || '11-50',
      biggestChallenge: (body.biggestChallenge || '').trim(),
      hoursPerWeek: parseHoursPerWeek(body.hoursPerWeek),
      moneyLostPerMonth: parseMoneyLostPerMonth(body.moneyLostPerMonth),
      contactName: (body.contactName || '').trim(),
      contactEmail: (body.contactEmail || '').trim().toLowerCase(),
      utmSource: (body.utmSource || '').trim(),
      prospectId: (body.prospectId || '').trim(),
      newsletterOptIn: isOptedIn(body.newsletterOptIn),
    };

    if (!intake.companyUrl || !intake.contactEmail) {
      return NextResponse.json({ error: 'companyUrl and contactEmail are required' }, { status: 400 });
    }

    if (!intake.companyUrl.startsWith('http')) {
      intake.companyUrl = `https://${intake.companyUrl}`;
    }

    // Junk guard: stop fake sites and dead email domains before the paid
    // pipeline runs or a report is emailed. 400 + field so the form can jump
    // back to the right step.
    const problem = checkIntakeShape(intake) ?? (await checkIntakeDns(intake));
    if (problem) {
      console.warn(`[snapshot] intake rejected (${problem.field}): url=${intake.companyUrl} email_domain=${intake.contactEmail.split('@')[1] ?? ''}`);
      return NextResponse.json({ error: problem.message, field: problem.field }, { status: 400 });
    }

    const db = getSupabase();
    const { data: audit, error } = await db
      .from('audits')
      .insert({
        audit_type: 'snapshot',
        status: 'pending',
        company_url: intake.companyUrl,
        company_name: intake.companyName,
        industry: intake.industry,
        employee_count_estimate: intake.employeeRange,
        contact_name: intake.contactName,
        contact_email: intake.contactEmail,
        intake_data: intake,
      })
      .select('id')
      .single();

    if (error || !audit) {
      console.error('Failed to create audit record:', error);
      return NextResponse.json({ error: 'Failed to create audit', detail: error?.message, code: error?.code }, { status: 500 });
    }

    const auditId = audit.id;

    // Hand off to /api/audit/process, a separate function invocation with its own
    // fresh maxDuration budget — this is the trampoline that lets the full pipeline
    // run longer than any single function's duration cap without a Vercel plan change.
    // /api/audit/process responds 202 immediately, so this await is fast (network
    // latency only, not pipeline duration).
    try {
      const triggerRes = await fetch(`${process.env.NEXT_PUBLIC_APP_URL}/api/audit/process`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-internal-secret': (process.env.INTERNAL_API_SECRET || '').trim(),
        },
        body: JSON.stringify({ auditId, intake }),
      });
      if (!triggerRes.ok) {
        throw new Error(`process route returned ${triggerRes.status}: ${await triggerRes.text()}`);
      }
    } catch (triggerErr) {
      console.error('[snapshot] failed to trigger process job:', triggerErr);
      await db
        .from('audits')
        .update({ status: 'failed', error_message: 'Failed to start audit pipeline' })
        .eq('id', auditId);
      return NextResponse.json({ error: 'Failed to start audit pipeline' }, { status: 500 });
    }

    // Hours Back opt-in: only when the box was ticked, and only after the junk
    // guard passed and the audit started. A failure never fails the audit: it
    // is logged as an error and stored on the row so it can be found and fixed.
    if (intake.newsletterOptIn) {
      const signup = await requestNewsletterSignup(intake.contactEmail, firstNameOf(intake.contactName));
      if (signup.status === 'failed') {
        console.error(`[snapshot] Hours Back opt-in FAILED for audit ${auditId}: ${signup.error}`);
      }
      const { error: saveErr } = await db
        .from('audits')
        .update({ intake_data: { ...intake, newsletterSignup: signup } })
        .eq('id', auditId);
      if (saveErr) console.error(`[snapshot] could not record opt-in result for audit ${auditId}:`, saveErr);
    }

    return NextResponse.json({ auditId });
  } catch (err) {
    console.error('[snapshot] error:', err);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
