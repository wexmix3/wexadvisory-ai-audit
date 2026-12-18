'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { checkIntakeShape, hostFromUrl, isPlausibleHost } from '@/lib/intake/shape';

// Read directly off window.location instead of next/navigation's useSearchParams —
// that hook forces this page into a <Suspense> boundary at build time for a value
// we only need once, client-side, for attribution. Not relevant to first paint.
function readTrackingParams() {
  if (typeof window === 'undefined') return { utmSource: '', prospectId: '', prefillUrl: '' };
  const params = new URLSearchParams(window.location.search);
  return {
    utmSource: params.get('utm_source') || '',
    prospectId: params.get('pid') || '',
    prefillUrl: params.get('url') || '',
  };
}

const INDUSTRIES = [
  'Professional Services',
  'SaaS / Technology',
  'Real Estate',
  'Healthcare / Medical',
  'E-Commerce / Retail',
  'Marketing / Creative Agency',
  'Legal Services',
  'Finance / Accounting',
  'Construction / Contracting',
  'Hospitality / Restaurant',
  'Manufacturing',
  'Other',
];

const EMPLOYEE_RANGES = [
  { value: '1-10', label: '1–10 employees' },
  { value: '11-50', label: '11–50 employees' },
  { value: '51-200', label: '51–200 employees' },
  { value: '200+', label: '200+ employees' },
];

type Step = 1 | 2 | 3;

export default function AuditPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [tracking] = useState(readTrackingParams);
  const [form, setForm] = useState(() => ({
    companyUrl: readTrackingParams().prefillUrl,
    companyName: '',
    industry: '',
    employeeRange: '11-50',
    biggestChallenge: '',
    hoursPerWeek: '',
    moneyLostPerMonth: '',
    contactName: '',
    contactEmail: '',
  }));

  // Hours Back opt-in. Starts unticked and is never pre-ticked from the URL.
  const [newsletterOptIn, setNewsletterOptIn] = useState(false);

  function update(key: string, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function validateStep1() {
    if (!form.companyUrl.trim()) return 'Please enter your website URL';
    if (!isPlausibleHost(hostFromUrl(form.companyUrl))) return 'Please enter your full website address, like yourcompany.com';
    if (!form.companyName.trim()) return 'Please enter your company name';
    return '';
  }

  function validateStep2() {
    if (!form.industry) return 'Please select your industry';
    if (!form.biggestChallenge.trim()) return 'Please tell us the part of the job you would never do again';
    if (!form.contactName.trim()) return 'Please enter your name';
    const problem = checkIntakeShape(form);
    return problem ? problem.message : '';
  }

  function handleStep1() {
    const err = validateStep1();
    if (err) { setError(err); return; }
    setError('');
    setStep(2);
  }

  async function handleSubmit() {
    const err = validateStep2();
    if (err) { setError(err); return; }
    setError('');
    setLoading(true);
    setStep(3);

    try {
      const res = await fetch('/api/audit/snapshot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, utmSource: tracking.utmSource, prospectId: tracking.prospectId, newsletterOptIn }),
      });
      const data = await res.json();
      if (!res.ok) throw Object.assign(new Error(data.error || 'Failed to start audit'), { field: data.field });
      router.push(`/results/${data.auditId}`);
    } catch (e) {
      setLoading(false);
      const field = (e as { field?: string }).field;
      setStep(field === 'companyUrl' || field === 'companyName' ? 1 : 2);
      setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
    }
  }

  return (
    <div className="min-h-screen bg-[#0A1628] flex items-center justify-center px-4 py-16">
      <div className="w-full max-w-lg">
        {/* Logo */}
        <div className="text-center mb-10">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/wex-mark-on-dark.svg" alt="" width={44} height={44} className="mx-auto mb-4" />
          <div className="text-[#C8A84B] text-sm font-semibold tracking-widest uppercase mb-2">Wex Advisory</div>
          <h1 className="text-white text-3xl font-bold">AI Opportunity Snapshot</h1>
          <p className="text-slate-400 mt-2 text-base">Free analysis · 2–3 minutes · No credit card</p>
        </div>

        {/* Progress */}
        <div className="flex items-center justify-center gap-2 mb-8">
          {[1, 2, 3].map((s) => (
            <div key={s} className="flex items-center gap-2">
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold transition-all ${
                  step >= s
                    ? 'bg-[#C8A84B] text-[#0A1628]'
                    : 'bg-slate-700 text-slate-400'
                }`}
              >
                {s}
              </div>
              {s < 3 && <div className={`w-12 h-0.5 ${step > s ? 'bg-[#C8A84B]' : 'bg-slate-700'}`} />}
            </div>
          ))}
        </div>

        <div className="bg-slate-800/50 border border-slate-700 rounded-2xl p-8">
          {/* Step 1: Company URL */}
          {step === 1 && (
            <div>
              <h2 className="text-white text-xl font-semibold mb-1">Your website</h2>
              <p className="text-slate-400 text-sm mb-6">We&apos;ll analyze your business to identify AI opportunities</p>

              <div className="space-y-4">
                <div>
                  <label className="text-slate-300 text-sm font-medium block mb-1.5">Website URL</label>
                  <input
                    type="url"
                    placeholder="yourcompany.com"
                    value={form.companyUrl}
                    onChange={(e) => update('companyUrl', e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleStep1()}
                    className="w-full bg-slate-900 border border-slate-600 text-white rounded-lg px-4 py-3 focus:outline-none focus:border-[#C8A84B] transition-colors placeholder-slate-500"
                  />
                </div>
                <div>
                  <label className="text-slate-300 text-sm font-medium block mb-1.5">Company name</label>
                  <input
                    type="text"
                    placeholder="Acme Inc"
                    value={form.companyName}
                    onChange={(e) => update('companyName', e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleStep1()}
                    className="w-full bg-slate-900 border border-slate-600 text-white rounded-lg px-4 py-3 focus:outline-none focus:border-[#C8A84B] transition-colors placeholder-slate-500"
                  />
                </div>
              </div>

              {error && <p className="text-red-400 text-sm mt-3">{error}</p>}

              <button
                onClick={handleStep1}
                className="w-full mt-6 bg-[#C8A84B] hover:bg-[#b8952e] text-[#0A1628] font-bold py-3.5 rounded-lg text-base transition-colors"
              >
                Analyze My Business →
              </button>
            </div>
          )}

          {/* Step 2: About your business */}
          {step === 2 && (
            <div>
              <h2 className="text-white text-xl font-semibold mb-1">Tell us about your business</h2>
              <p className="text-slate-400 text-sm mb-6">A few quick questions to calibrate your analysis</p>

              <div className="space-y-4">
                <div>
                  <label htmlFor="industry" className="text-slate-300 text-sm font-medium block mb-1.5">Industry</label>
                  <select
                    id="industry"
                    value={form.industry}
                    onChange={(e) => update('industry', e.target.value)}
                    className="w-full bg-slate-900 border border-slate-600 text-white rounded-lg px-4 py-3 focus:outline-none focus:border-[#C8A84B] transition-colors"
                  >
                    <option value="">Select industry...</option>
                    {INDUSTRIES.map((i) => (
                      <option key={i} value={i}>{i}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-slate-300 text-sm font-medium block mb-1.5">Team size</label>
                  <div className="grid grid-cols-2 gap-2">
                    {EMPLOYEE_RANGES.map((r) => (
                      <button
                        key={r.value}
                        onClick={() => update('employeeRange', r.value)}
                        className={`py-2.5 px-3 rounded-lg text-sm font-medium border transition-colors ${
                          form.employeeRange === r.value
                            ? 'bg-[#C8A84B] border-[#C8A84B] text-[#0A1628]'
                            : 'bg-slate-900 border-slate-600 text-slate-300 hover:border-slate-400'
                        }`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="biggestChallenge" className="text-slate-300 text-sm font-medium block mb-1.5">
                    What part of your job (or your team&apos;s) would you happily never do again?
                  </label>
                  <textarea
                    id="biggestChallenge"
                    placeholder="e.g. building the weekly sales report by hand, chasing unpaid invoices"
                    value={form.biggestChallenge}
                    onChange={(e) => update('biggestChallenge', e.target.value)}
                    rows={3}
                    className="w-full bg-slate-900 border border-slate-600 text-white rounded-lg px-4 py-3 focus:outline-none focus:border-[#C8A84B] transition-colors placeholder-slate-500 resize-none"
                  />
                </div>

                <div>
                  <label htmlFor="hoursPerWeek" className="text-slate-300 text-sm font-medium block mb-1.5">
                    About how many hours a week does it take? (optional)
                  </label>
                  <input
                    id="hoursPerWeek"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={168}
                    step="any"
                    placeholder="e.g. 5"
                    value={form.hoursPerWeek}
                    onChange={(e) => update('hoursPerWeek', e.target.value)}
                    className="w-full bg-slate-900 border border-slate-600 text-white rounded-lg px-4 py-3 focus:outline-none focus:border-[#C8A84B] transition-colors placeholder-slate-500"
                  />
                </div>

                <div>
                  <label htmlFor="moneyLostPerMonth" className="text-slate-300 text-sm font-medium block mb-1.5">
                    Roughly what do mistakes, missed charges or late payments in that work cost you a month? (optional, a guess is fine)
                  </label>
                  <input
                    id="moneyLostPerMonth"
                    type="text"
                    inputMode="numeric"
                    placeholder="e.g. $500"
                    value={form.moneyLostPerMonth}
                    onChange={(e) => update('moneyLostPerMonth', e.target.value)}
                    className="w-full bg-slate-900 border border-slate-600 text-white rounded-lg px-4 py-3 focus:outline-none focus:border-[#C8A84B] transition-colors placeholder-slate-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-slate-300 text-sm font-medium block mb-1.5">Your name</label>
                    <input
                      type="text"
                      placeholder="Jane Smith"
                      value={form.contactName}
                      onChange={(e) => update('contactName', e.target.value)}
                      className="w-full bg-slate-900 border border-slate-600 text-white rounded-lg px-4 py-3 focus:outline-none focus:border-[#C8A84B] transition-colors placeholder-slate-500"
                    />
                  </div>
                  <div>
                    <label className="text-slate-300 text-sm font-medium block mb-1.5">Work email</label>
                    <input
                      type="email"
                      placeholder="jane@company.com"
                      value={form.contactEmail}
                      onChange={(e) => update('contactEmail', e.target.value)}
                      className="w-full bg-slate-900 border border-slate-600 text-white rounded-lg px-4 py-3 focus:outline-none focus:border-[#C8A84B] transition-colors placeholder-slate-500"
                    />
                  </div>
                </div>

                {/* Unticked by default, always. Ticking only triggers a confirm email; nobody joins without clicking it. */}
                <label htmlFor="newsletterOptIn" className="flex items-start gap-3 cursor-pointer select-none">
                  <input
                    id="newsletterOptIn"
                    type="checkbox"
                    checked={newsletterOptIn}
                    onChange={(e) => setNewsletterOptIn(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[#C8A84B] cursor-pointer"
                  />
                  <span className="text-slate-300 text-sm">
                    Also send me the Hours Back newsletter
                    <span className="block text-slate-500 text-xs mt-0.5">Weekly AI tips for small business owners. You&apos;ll get a confirm email first. Unsubscribe in one click.</span>
                  </span>
                </label>
              </div>

              {error && <p className="text-red-400 text-sm mt-3">{error}</p>}

              <div className="flex gap-3 mt-6">
                <button
                  onClick={() => { setStep(1); setError(''); }}
                  className="px-5 py-3.5 border border-slate-600 text-slate-300 hover:text-white rounded-lg text-sm font-medium transition-colors"
                >
                  ← Back
                </button>
                <button
                  onClick={handleSubmit}
                  disabled={loading}
                  className="flex-1 bg-[#C8A84B] hover:bg-[#b8952e] text-[#0A1628] font-bold py-3.5 rounded-lg text-base transition-colors disabled:opacity-50"
                >
                  Generate My Snapshot →
                </button>
              </div>

              <p className="text-slate-500 text-xs text-center mt-3">
                {newsletterOptIn
                  ? 'Your email is used to send your report and, once you confirm, Hours Back. No spam.'
                  : 'Your email is only used to send your report. No spam.'}
              </p>
            </div>
          )}

          {/* Step 3: Processing */}
          {step === 3 && (
            <div className="text-center py-8">
              <div className="w-16 h-16 mx-auto mb-6 relative">
                <div className="absolute inset-0 border-4 border-slate-700 rounded-full" />
                <div className="absolute inset-0 border-4 border-[#C8A84B] border-t-transparent rounded-full animate-spin" />
              </div>
              <h2 className="text-white text-xl font-semibold mb-2">Analyzing {form.companyName}...</h2>
              <p className="text-slate-400 text-sm">
                Researching your business, identifying workflows, and quantifying AI opportunities
              </p>
              <div className="mt-8 space-y-2 text-left max-w-xs mx-auto">
                {[
                  'Scraping website content...',
                  'Analyzing job signals & tech stack...',
                  'Benchmarking against industry peers...',
                  'Quantifying automation opportunities...',
                  'Generating your report...',
                ].map((msg, i) => (
                  <div key={i} className="flex items-center gap-2 text-slate-400 text-sm">
                    <div className="w-1.5 h-1.5 rounded-full bg-[#C8A84B] animate-pulse" style={{ animationDelay: `${i * 0.3}s` }} />
                    {msg}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <p className="text-slate-600 text-xs text-center mt-4">
          Powered by Wex Advisory · AI analysis benchmarked against 12 industries
        </p>
      </div>
    </div>
  );
}
