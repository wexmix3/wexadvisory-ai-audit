// Hours Back opt-in from the audit form (2026-12-18, AGENT STACK GO).
// The audit page has an UNTICKED box, "Also send me the Hours Back newsletter".
// Only when it is ticked does /api/audit/snapshot call this, which asks
// wexadvisory.com to send its double opt-in confirm email. Nobody is added to
// the list here: the address joins only when its owner clicks the confirm link.
//
// Called server-side because the wexadvisory.com route sends no CORS headers.
// SIGNUP_PARTNER_KEY (same value on both Vercel projects) lifts that route's
// per-IP limit, which every request from this server would otherwise share.
// A failure never fails the audit; the caller logs it and stores it on the row.

export const NEWSLETTER_SOURCE = 'agent-stack';
const DEFAULT_URL = 'https://www.wexadvisory.com/api/subscribe';

export type SubscribeResult =
  | { status: 'sent'; at: string }
  | { status: 'failed'; at: string; error: string };

export async function requestNewsletterSignup(
  email: string,
  firstName: string,
  fetchImpl: typeof fetch = fetch,
): Promise<SubscribeResult> {
  const at = new Date().toISOString();
  const url = (process.env.NEWSLETTER_SUBSCRIBE_URL || DEFAULT_URL).trim();
  const key = (process.env.SIGNUP_PARTNER_KEY || '').replace(/^﻿/, '').trim();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (key) headers['x-signup-key'] = key;
  else if (process.env.VERCEL_ENV === 'production') {
    // Not fatal (the call can still succeed), but without the key every opt-in
    // shares one per-IP bucket of 5 per 10 minutes and the rest fail with 429.
    console.error('[newsletter] SIGNUP_PARTNER_KEY is not set: opt-ins will be rate limited');
  }
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ email, firstName, source: NEWSLETTER_SOURCE }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      const text = (await res.text().catch(() => '')).slice(0, 300);
      return { status: 'failed', at, error: `HTTP ${res.status}: ${text}` };
    }
    return { status: 'sent', at };
  } catch (err) {
    return { status: 'failed', at, error: err instanceof Error ? err.message : String(err) };
  }
}

/** First word of the name the form collected, for the confirm email's greeting. */
export function firstNameOf(contactName: string): string {
  return contactName.trim().split(/\s+/)[0]?.slice(0, 60) ?? '';
}

/** Only a literal `true` counts as a tick. Strings, 1, "on" and missing all mean no. */
export function isOptedIn(v: unknown): boolean {
  return v === true;
}
