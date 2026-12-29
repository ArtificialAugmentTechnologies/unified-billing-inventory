// # Official Artificial Augment Technologies (A² Technologies) Brand Components
// # Strictly follows A2_Technologies_Brand_Guide.pdf (Ink Navy #1B1934, Augment Orange #FF5F2E, Cream #F6F3EC)
import React from 'react';
import { Globe, Instagram, Linkedin, Mail, MapPin, Phone, ShieldCheck } from 'lucide-react';

export type A2LogoVariant = 'colour' | 'reversed' | 'mono';

export function A2LogoMark({
  variant = 'colour',
  className = 'h-7 w-7',
}: {
  variant?: A2LogoVariant;
  className?: string;
}) {
  const frameStroke =
    variant === 'reversed' ? '#F6F3EC' : variant === 'mono' ? 'currentColor' : '#1B1934';
  const arrowColor = variant === 'mono' ? 'currentColor' : '#FF5F2E';

  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      {/* Open rounded bracket frame */}
      <path
        d="M39 10H16C12.6863 10 10 12.6863 10 16V48C10 51.3137 12.6863 54 16 54H48C51.3137 54 54 51.3137 54 48V34"
        stroke={frameStroke}
        strokeWidth="4.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Geometric bold A centered inside */}
      <path
        d="M20.5 44L31.5 18L42.5 44M24.2 35.8H38.8"
        stroke={frameStroke}
        strokeWidth="4.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Upward arrowhead on the right stem */}
      <path d="M50.5 34.5L54 27.5L57.5 34.5Z" fill={arrowColor} />
      {/* Iconic breaking Augment Orange chevron above-right */}
      <path
        d="M45.5 23.5L50.5 11.5L55.5 23.5"
        stroke={arrowColor}
        strokeWidth="4.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function A2FullLogo({
  variant = 'reversed',
  compact = false,
  className = '',
}: {
  variant?: 'colour' | 'reversed';
  compact?: boolean;
  className?: string;
}) {
  const isReversed = variant === 'reversed';
  const wordColor = isReversed ? 'text-[#F6F3EC]' : 'text-[#1B1934]';
  const taglineColor = isReversed ? 'text-[#C9C6D8]' : 'text-[#5F5C72]';

  return (
    <div className={`inline-flex items-center ${compact ? 'gap-2' : 'gap-3'} ${className}`}>
      <A2LogoMark variant={variant} className={compact ? 'h-7 w-7 shrink-0' : 'h-10 w-10 shrink-0'} />
      <div className="min-w-0 leading-none">
        <div
          className={`flex items-baseline whitespace-nowrap tracking-[-0.02em] ${
            compact ? 'text-[13px]' : 'text-[20px]'
          } ${wordColor}`}
        >
          <span className="font-extrabold">A</span>
          <sup
            className={`font-extrabold text-[#FF5F2E] ${
              compact ? 'ml-0.5 text-[8px] -top-1' : 'ml-0.5 text-[11px] -top-2'
            }`}
          >
            2
          </sup>
          <span className={`font-normal ${compact ? 'ml-1' : 'ml-1.5'}`}>Technologies</span>
        </div>
        <div
          className={`font-mono uppercase ${taglineColor} ${
            compact
              ? 'mt-0.5 text-[6.5px] tracking-[0.22em]'
              : 'mt-1 text-[8.5px] tracking-[0.28em]'
          }`}
        >
          Artificial Augment
        </div>
      </div>
    </div>
  );
}

const A2_DOMAINS = [
  { num: '01', name: 'Data Analytics' },
  { num: '02', name: 'Data Visualization' },
  { num: '03', name: 'Power Platform' },
  { num: '04', name: 'Data Engineering' },
  { num: '05', name: 'Cloud Computing' },
  { num: '06', name: 'Agentic AI (Forward Deployed AI Engineering)' },
] as const;

export function A2BrandShowcase() {
  return (
    <div className="overflow-hidden rounded-2xl border border-[#1B1934]/15 bg-[#F6F3EC] shadow-sm">
      {/* Top Ink Navy Editorial Banner */}
      <div className="relative overflow-hidden bg-[#1B1934] px-6 py-7 text-[#F6F3EC] sm:px-8 sm:py-9">
        <div
          className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full opacity-20 blur-3xl"
          style={{ background: '#FF5F2E' }}
        />
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-xl space-y-4">
            <A2FullLogo variant="reversed" />
            <div className="h-[2px] w-14 bg-[#FF5F2E]" />
            <h2 className="text-xl font-extrabold leading-snug tracking-tight text-[#F6F3EC] sm:text-2xl">
              Automating SME operations with simple, low-cost AI &amp; software solutions.
            </h2>
            <p className="text-xs leading-relaxed text-[#C9C6D8] sm:text-sm">
              Artificial Augment Technologies (A² Technologies) is an AI-based startup working across
              all verticals and operations — building smart websites, applications, and industry
              training programs for businesses, students, and colleges.
            </p>
          </div>
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <span className="rounded-full border border-[#FF5F2E]/50 bg-[#FF5F2E]/15 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[#FF8A65]">
              Edition Dec 2026
            </span>
            <a
              href="https://www.artificialaugmenttechnologies.com"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 font-mono text-[11px] text-[#F6F3EC] transition hover:border-[#FF5F2E]/60 hover:bg-white/10"
            >
              <Globe className="h-3.5 w-3.5 text-[#FF5F2E]" />
              www.artificialaugmenttechnologies.com
            </a>
          </div>
        </div>
      </div>

      {/* Cream Body */}
      <div className="space-y-6 p-6 sm:p-8">
        {/* 6 Core Domains */}
        <div>
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.25em] text-[#FF5F2E]">
              Our Domains
            </span>
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#5F5C72]">
              40+ Placed · 6–20 LPA
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {A2_DOMAINS.map((d) => (
              <div
                key={d.num}
                className="rounded-xl bg-[#1B1934] px-4 py-3.5 text-[#F6F3EC] shadow-xs transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <div className="font-mono text-[10px] font-bold tracking-widest text-[#FF5F2E]">
                  {d.num}
                </div>
                <div className="mt-1 text-sm font-bold leading-snug">{d.name}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Offices & Registration */}
        <div>
          <div className="mb-3 font-mono text-[10px] font-bold uppercase tracking-[0.25em] text-[#FF5F2E]">
            Offices &amp; Registration
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-[#1B1934]/12 bg-white p-4">
              <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#5F5C72]">
                <MapPin className="h-3.5 w-3.5 text-[#FF5F2E]" /> Main Office — Bengaluru
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#1B1934]">
                No. 6, 5th Main, 8th Block, Mallapareddy Layout, Koramangala 8th Block, Bengaluru
                560095
              </p>
            </div>
            <div className="rounded-xl border border-[#1B1934]/12 bg-white p-4">
              <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#5F5C72]">
                <MapPin className="h-3.5 w-3.5 text-[#FF5F2E]" /> Branch Office — Salem
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#1B1934]">
                No. 45, 1st Floor, Kalaimagal Street, near City Express Parcel Service, Swarnapuri,
                Salem 636016
              </p>
              <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-md bg-[#F6F3EC] px-2 py-1 font-mono text-[10px] font-bold text-[#1B1934]">
                <ShieldCheck className="h-3 w-3 text-[#FF5F2E]" />
                UDYAM-TN-20-0255974
              </div>
            </div>
          </div>
        </div>

        {/* Contact Strip */}
        <div>
          <div className="mb-3 font-mono text-[10px] font-bold uppercase tracking-[0.25em] text-[#FF5F2E]">
            Contact
          </div>
          <div className="grid gap-2.5 rounded-xl border border-[#1B1934]/12 bg-white p-4 text-xs text-[#1B1934] sm:grid-cols-2 lg:grid-cols-3">
            <a
              href="tel:+919344352823"
              className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-[#F6F3EC]"
            >
              <Phone className="h-3.5 w-3.5 shrink-0 text-[#FF5F2E]" />
              <span className="font-semibold tabular-nums">+91 93443 52823</span>
            </a>
            <a
              href="mailto:admin@artificialaugmenttechnologies.com"
              className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-[#F6F3EC]"
            >
              <Mail className="h-3.5 w-3.5 shrink-0 text-[#FF5F2E]" />
              <span className="truncate font-semibold">admin@artificialaugmenttechnologies.com</span>
            </a>
            <a
              href="mailto:hr@artificialaugmenttechnologies.com"
              className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-[#F6F3EC]"
            >
              <Mail className="h-3.5 w-3.5 shrink-0 text-[#FF5F2E]" />
              <span className="truncate font-semibold">hr@artificialaugmenttechnologies.com</span>
            </a>
            <a
              href="https://www.artificialaugmenttechnologies.com"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-[#F6F3EC]"
            >
              <Globe className="h-3.5 w-3.5 shrink-0 text-[#FF5F2E]" />
              <span className="truncate font-semibold">www.artificialaugmenttechnologies.com</span>
            </a>
            <div className="flex items-center gap-2 rounded-lg px-2 py-1.5">
              <Instagram className="h-3.5 w-3.5 shrink-0 text-[#FF5F2E]" />
              <span className="font-semibold">@artificialaugmenttech</span>
            </div>
            <a
              href="https://linkedin.com/company/artificialaugmenttech"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-[#F6F3EC]"
            >
              <Linkedin className="h-3.5 w-3.5 shrink-0 text-[#FF5F2E]" />
              <span className="truncate font-semibold">linkedin.com/company/artificialaugmenttech</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
