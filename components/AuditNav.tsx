'use client';

import Link from 'next/link';

export default function AuditNav() {
  return (
    <header className="fixed top-0 left-0 right-0 z-50 bg-[#0A1628]/95 backdrop-blur border-b border-white/10">
      <div className="max-w-5xl mx-auto px-5 py-3 flex items-center justify-between">
        <a
          href="https://wexadvisory.com"
          className="flex items-center gap-1.5 text-slate-400 hover:text-white text-sm transition-colors"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
          wexadvisory.com
        </a>

        <Link href="/" className="flex items-center gap-2.5">
          {/* Wex Advisory mark: navy cell, cream W, gold fill handle (on-dark version) */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/wex-mark-on-dark.svg" alt="" width={32} height={32} />
          <span className="text-white font-bold text-base tracking-tight">
            Wex <span className="font-medium">Advisory</span>
          </span>
        </Link>

        <a
          href="https://calendly.com/maxwexley-wexadvisory/30min"
          target="_blank"
          rel="noopener noreferrer"
          className="bg-[#C8A84B] hover:bg-[#b8952e] text-[#0A1628] font-bold text-sm px-4 py-2 rounded-lg transition-colors"
        >
          Book a Call
        </a>
      </div>
    </header>
  );
}
