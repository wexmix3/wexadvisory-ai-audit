// Checks lib/newsletter/subscribe: the Hours Back opt-in from the audit form.
// Offline only: a fake fetch, no network, no DB, no email sent.
// Run: node --experimental-strip-types scripts/check-newsletter-optin.ts

import assert from 'node:assert/strict';
import { firstNameOf, isOptedIn, requestNewsletterSignup } from '../lib/newsletter/subscribe.ts';

let checks = 0;
async function check(name: string, fn: () => void | Promise<void>) {
  await fn();
  checks++;
  console.log(`ok  ${name}`);
}

type Seen = { url: string; headers: Record<string, string>; body: Record<string, unknown> };
function fakeFetch(respond: () => Response | Promise<Response>, seen: Seen[]) {
  return (async (url: string, init: { headers: Record<string, string>; body: string }) => {
    seen.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    return respond();
  }) as unknown as typeof fetch;
}

await check('only a literal true counts as a tick', () => {
  assert.equal(isOptedIn(true), true);
  for (const v of [false, 'true', 'on', 1, undefined, null, {}]) assert.equal(isOptedIn(v), false);
});

await check('first name is the first word of the name', () => {
  assert.equal(firstNameOf('  Jane   Smith '), 'Jane');
  assert.equal(firstNameOf(''), '');
});

await check('sends email, first name and source agent-stack to wexadvisory.com, with the partner key', async () => {
  delete process.env.NEWSLETTER_SUBSCRIBE_URL;
  process.env.SIGNUP_PARTNER_KEY = '﻿' + 'k'.repeat(40) + ' ';
  const seen: Seen[] = [];
  const r = await requestNewsletterSignup('jane@acme.com', 'Jane', fakeFetch(() => new Response('{"ok":true}'), seen));
  assert.equal(r.status, 'sent');
  assert.equal(seen.length, 1);
  assert.equal(seen[0].url, 'https://www.wexadvisory.com/api/subscribe');
  assert.deepEqual(seen[0].body, { email: 'jane@acme.com', firstName: 'Jane', source: 'agent-stack' });
  assert.equal(seen[0].headers['x-signup-key'], 'k'.repeat(40));
});

await check('no partner key set: no header sent', async () => {
  delete process.env.SIGNUP_PARTNER_KEY;
  const seen: Seen[] = [];
  await requestNewsletterSignup('a@b.com', '', fakeFetch(() => new Response('{}'), seen));
  assert.equal(seen[0].headers['x-signup-key'], undefined);
});

await check('a non-2xx answer is a failure with the status and body, not a throw', async () => {
  const r = await requestNewsletterSignup('a@b.com', '', fakeFetch(() => new Response('{"error":"Too many requests"}', { status: 429 }), []));
  assert.equal(r.status, 'failed');
  assert.match(r.status === 'failed' ? r.error : '', /HTTP 429: .*Too many requests/);
});

await check('a network error is a failure, not a throw', async () => {
  const r = await requestNewsletterSignup('a@b.com', '', (async () => { throw new Error('ECONNRESET'); }) as unknown as typeof fetch);
  assert.equal(r.status, 'failed');
  assert.match(r.status === 'failed' ? r.error : '', /ECONNRESET/);
});

await check('NEWSLETTER_SUBSCRIBE_URL overrides the target (local testing)', async () => {
  process.env.NEWSLETTER_SUBSCRIBE_URL = 'http://localhost:3001/api/subscribe';
  const seen: Seen[] = [];
  await requestNewsletterSignup('a@b.com', '', fakeFetch(() => new Response('{}'), seen));
  assert.equal(seen[0].url, 'http://localhost:3001/api/subscribe');
  delete process.env.NEWSLETTER_SUBSCRIBE_URL;
});

console.log(`\n${checks} checks passed`);
