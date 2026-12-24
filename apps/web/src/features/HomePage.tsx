// # Home Landing Page (company-tailored hero banner, company profile info, quick actions, Bricolage Grotesque + IBM Plex Mono)
import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDate } from '@ubi/shared';
import {
  Archive,
  ArrowRight,
  BarChart3,
  BookOpen,
  Boxes,
  Building2,
  CheckCircle2,
  Factory,
  MapPin,
  Package,
  Phone,
  Plus,
  Receipt,
  ShieldCheck,
  ShoppingCart,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { CompanyProfileDto, MeDto } from '../lib/types';

export function HomePage() {
  const qc = useQueryClient();
  const me = qc.getQueryData<MeDto>(['me']);
  const isBhagavathi = me?.selectedCompany === 'BHAGAVATHI';

  const [uiTheme, setUiTheme] = React.useState<'v1' | 'v2' | 'v3'>(() => {
    const attr = document.documentElement.getAttribute('data-theme');
    return attr === 'v1' || attr === 'v2' || attr === 'v3' ? attr : 'v3';
  });

  React.useEffect(() => {
    const onTheme = (e: Event) => {
      const detail = (e as CustomEvent<'v1' | 'v2' | 'v3'>).detail;
      if (detail) setUiTheme(detail);
    };
    window.addEventListener('ubi-theme-change', onTheme);
    return () => window.removeEventListener('ubi-theme-change', onTheme);
  }, []);

  const companyQuery = useQuery({
    queryKey: ['company', me?.selectedCompany],
    queryFn: () => apiFetch<CompanyProfileDto>('/company'),
    enabled: !!me?.selectedCompany,
  });
  const co = companyQuery.data;

  const companyName = co?.name ?? (isBhagavathi ? 'Sri Bhagavathi Fittings' : 'Sri Angalamman Fittings');
  const divisionBadge = isBhagavathi ? 'Hardware & Welding Fittings Division' : 'Two-Wheeler Accessories & Spares Division';
  const companyBio = isBhagavathi
    ? 'Supplying welding consumables, heavy hardware, and agricultural fittings across Salem & Tamil Nadu with GST-compliant invoicing and supplier tracking.'
    : 'Manufacturing & wholesaling two-wheeler bumpers, crash guards, backrest sets, and spares with real-time production, stock, and dealer billing.';
  const heroImg = isBhagavathi ? '/banner-bhagavathi.jpg' : '/home-angalamman.jpg';

  const quickLinks = isBhagavathi
    ? [
        {
          title: 'Hardware & Tax Billing',
          code: 'SALES / GST',
          desc: 'Issue hardware & GST invoices, estimates, and print A4/Half-A4 bills.',
          to: '/sales?new=1',
          icon: Receipt,
          iconCls: 'bg-[#059669] text-white',
          cardTint: 'hover:border-[#059669]/45',
        },
        {
          title: 'Supplier Purchase Entry',
          code: 'PURCHASE',
          desc: 'Log supplier hardware & welding bills, freight, and payment settlements.',
          to: '/purchases?new=1',
          icon: ShoppingCart,
          iconCls: 'bg-[#572F95] text-white',
          cardTint: 'hover:border-[#572F95]/45',
        },
        {
          title: 'Hardware Stock & Ledger',
          code: 'INVENTORY',
          desc: 'Check live warehouse quantities, low-stock alerts & stock adjustments.',
          to: '/inventory',
          icon: Boxes,
          iconCls: 'bg-[#B78D33] text-white',
          cardTint: 'hover:border-[#B78D33]/45',
        },
        {
          title: 'Product & HSN Catalog',
          code: 'ITEMS',
          desc: 'Browse hardware SKUs, HSN codes, GST slabs & dealer/retail rates.',
          to: '/items',
          icon: Package,
          iconCls: 'bg-[#28104F] text-[#E1C07B]',
          cardTint: 'hover:border-[#28104F]/45',
        },
        {
          title: 'Customers & Suppliers',
          code: 'LEDGERS',
          desc: 'Manage buyer/seller accounts, GSTINs, balances & party statements.',
          to: '/ledgers/new',
          icon: BookOpen,
          iconCls: 'bg-[#6D28D9] text-white',
          cardTint: 'hover:border-[#6D28D9]/45',
        },
        {
          title: 'Past Bills & FY Archive',
          code: 'ARCHIVE',
          desc: 'Search previous financial year bills, totals & party-wise history.',
          to: '/past-bills',
          icon: Archive,
          iconCls: 'bg-[#1F234B] text-[#E1C07B]',
          cardTint: 'hover:border-[#1F234B]/45',
        },
      ]
    : [
        {
          title: 'Two-Wheeler GST Billing',
          code: 'SALES / GST',
          desc: 'Create dealer GST invoices, delivery challans & copy previous bills.',
          to: '/sales?new=1',
          icon: Receipt,
          iconCls: 'bg-[#572F95] text-white',
          cardTint: 'hover:border-[#572F95]/45',
        },
        {
          title: 'Raw Material Purchases',
          code: 'PURCHASE',
          desc: 'Record electroplating, pipe & fastener supplier bills with auto-stock.',
          to: '/purchases?new=1',
          icon: ShoppingCart,
          iconCls: 'bg-[#059669] text-white',
          cardTint: 'hover:border-[#059669]/45',
        },
        {
          title: 'Production & Assembly',
          code: 'PRODUCTION',
          desc: 'Convert raw materials into finished bumpers, guards & track unit cost.',
          to: '/production',
          icon: Factory,
          iconCls: 'bg-[#28104F] text-[#E1C07B]',
          cardTint: 'hover:border-[#28104F]/45',
        },
        {
          title: 'Spares & Stock Ledger',
          code: 'INVENTORY',
          desc: 'Monitor finished goods & raw stock levels with full movement history.',
          to: '/inventory',
          icon: Boxes,
          iconCls: 'bg-[#B78D33] text-white',
          cardTint: 'hover:border-[#B78D33]/45',
        },
        {
          title: 'Dealers & Party Ledgers',
          code: 'LEDGERS',
          desc: 'Add two-wheeler dealers, check live CR/DR balances & statements.',
          to: '/ledgers/new',
          icon: BookOpen,
          iconCls: 'bg-[#6D28D9] text-white',
          cardTint: 'hover:border-[#6D28D9]/45',
        },
        {
          title: 'GST & TaxWise Reports',
          code: 'REPORTS',
          desc: 'Export GSTR summaries, HSN totals, sales & purchase registers.',
          to: '/reports',
          icon: BarChart3,
          iconCls: 'bg-[#1F234B] text-[#E1C07B]',
          cardTint: 'hover:border-[#1F234B]/45',
        },
      ];

  return (
    <div className="space-y-5">
      {/* Seamless Full-Bleed Blended Hero Welcome Card (adapts to V1 dark Plum vs V2/V3 light) */}
      <div
        className={`relative overflow-hidden rounded-2xl border shadow-sm min-h-[290px] ${
          uiTheme === 'v1' ? 'border-[#4A265A] bg-[#23112B]' : 'border-border bg-surface'
        }`}
      >
        <img
          src={heroImg}
          alt={companyName}
          className="absolute inset-0 h-full w-full scale-[1.07] origin-top-left object-cover object-right"
        />
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              uiTheme === 'v1'
                ? 'linear-gradient(95deg, rgba(35,17,43,0.97) 0%, rgba(51,26,63,0.90) 44%, rgba(35,17,43,0.48) 68%, rgba(25,11,32,0.18) 100%)'
                : 'linear-gradient(95deg, rgba(255,255,255,0.98) 0%, rgba(247,241,232,0.95) 42%, rgba(247,241,232,0.58) 64%, rgba(40,16,79,0.12) 100%)',
          }}
        />

        <div className="relative z-10 flex max-w-2xl flex-col justify-between p-6 lg:p-8">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 font-mono text-[11px] font-semibold shadow-2xs ${
                  uiTheme === 'v1'
                    ? 'border-[#E5B869]/40 bg-white/10 text-[#F3D28F]'
                    : 'border-accent/80 bg-white/90 text-ink'
                }`}
              >
                <span className="h-2 w-2 rounded-full bg-success" />
                WELCOME BACK · {formatDate(new Date())}
              </span>
              <span
                className={`rounded-full px-3 py-1 font-mono text-[11px] font-semibold ${
                  uiTheme === 'v1'
                    ? 'border border-[#E5B869]/35 bg-[#331A3F] text-[#E5B869]'
                    : 'bg-navy text-accent'
                }`}
              >
                {divisionBadge}
              </span>
            </div>

            <h1 className={`text-2xl font-extrabold tracking-tight sm:text-3xl ${uiTheme === 'v1' ? 'text-white' : 'text-ink'}`}>
              {companyName}
            </h1>

            <p className={`text-sm font-medium leading-relaxed ${uiTheme === 'v1' ? 'text-purple-100/85' : 'text-muted'}`}>
              {companyBio}
            </p>

            {/* Live Company Information Strip */}
            <div className="flex flex-wrap items-center gap-2 pt-1 font-mono text-[11px]">
              {co?.gstin && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-semibold ${
                    uiTheme === 'v1'
                      ? 'border-white/15 bg-white/10 text-white'
                      : 'border-border bg-white/90 text-ink'
                  }`}
                >
                  <Building2 className={`h-3.5 w-3.5 ${uiTheme === 'v1' ? 'text-[#E5B869]' : 'text-primary'}`} />
                  GSTIN: {co.gstin}
                </span>
              )}
              {co?.addressLines?.length ? (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 ${
                    uiTheme === 'v1'
                      ? 'border-white/15 bg-white/10 text-purple-100'
                      : 'border-border bg-white/90 text-ink'
                  }`}
                >
                  <MapPin className={`h-3.5 w-3.5 ${uiTheme === 'v1' ? 'text-[#E5B869]' : 'text-warning'}`} />
                  {co.addressLines.join(', ')}
                </span>
              ) : null}
              {co?.phones?.length ? (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 ${
                    uiTheme === 'v1'
                      ? 'border-white/15 bg-white/10 text-purple-100'
                      : 'border-border bg-white/90 text-ink'
                  }`}
                >
                  <Phone className={`h-3.5 w-3.5 ${uiTheme === 'v1' ? 'text-emerald-300' : 'text-success'}`} />
                  {co.phones[0]}
                </span>
              ) : null}
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              to="/sales?new=1"
              className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold shadow-sm transition-all ${
                uiTheme === 'v1'
                  ? 'bg-[#E5B869] text-[#23112B] hover:bg-[#f0cb7f]'
                  : 'bg-primary text-white hover:bg-primary-hover'
              }`}
            >
              <Plus className={`h-4 w-4 ${uiTheme === 'v1' ? 'text-[#23112B]' : 'text-accent'}`} />
              <span>New Sales Bill</span>
              <ArrowRight className={`h-4 w-4 ${uiTheme === 'v1' ? 'text-[#23112B]' : 'text-accent'}`} />
            </Link>
            <Link
              to="/reports"
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold shadow-2xs transition-colors ${
                uiTheme === 'v1'
                  ? 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                  : 'border-border bg-white/95 text-ink hover:bg-zebra'
              }`}
            >
              <BarChart3 className={`h-4 w-4 ${uiTheme === 'v1' ? 'text-[#E5B869]' : 'text-primary'}`} />
              <span>Reports</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Company-Tailored Quick Workspace Cards */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#28104F]">
            {isBhagavathi ? 'Bhagavathi Quick Workspace' : 'Angalamman Quick Workspace'}
          </h2>
          <span className="font-mono text-xs font-medium text-muted">SELECT MODULE</span>
        </div>
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {quickLinks.map((q, idx) => {
            if (uiTheme === 'v2') {
              const lightTints = [
                'from-white via-white to-[#F5EFF8] border-[#E8DDF2]',
                'from-white via-white to-[#ECFDF5] border-[#D1FAE5]',
                'from-white via-white to-[#FEF9EC] border-[#F6E2B3]',
                'from-white via-white to-[#F3E8FF] border-[#E9D5FF]',
                'from-white via-white to-[#EFF6FF] border-[#DBEAFE]',
                'from-white via-white to-[#FDF2F8] border-[#FCE7F3]',
              ];
              return (
                <Link
                  key={q.title}
                  to={q.to}
                  className={`group flex items-start gap-3.5 rounded-2xl border bg-gradient-to-br p-4 shadow-2xs transition-all hover:-translate-y-0.5 hover:shadow-md ${lightTints[idx % lightTints.length]}`}
                >
                  <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-xs ${q.iconCls}`}>
                    <q.icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                        {q.code}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                    </div>
                    <h3 className="mt-0.5 text-sm font-bold text-ink group-hover:text-primary">{q.title}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-muted">{q.desc}</p>
                  </div>
                </Link>
              );
            }

            const mixedStyles =
              uiTheme === 'v1'
                ? [
                    'radial-gradient(circle at 92% 16%, rgba(229, 184, 105, 0.28), transparent 60%), linear-gradient(135deg, #23112B 0%, #331A3F 100%)',
                    'radial-gradient(circle at 92% 16%, rgba(16, 185, 129, 0.24), transparent 60%), linear-gradient(135deg, #23112B 0%, #1F2937 100%)',
                    'radial-gradient(circle at 92% 16%, rgba(245, 158, 11, 0.24), transparent 60%), linear-gradient(135deg, #23112B 0%, #3B2314 100%)',
                    'radial-gradient(circle at 92% 16%, rgba(168, 85, 247, 0.28), transparent 60%), linear-gradient(135deg, #23112B 0%, #4C1D95 100%)',
                    'radial-gradient(circle at 92% 16%, rgba(56, 189, 248, 0.22), transparent 60%), linear-gradient(135deg, #23112B 0%, #1E293B 100%)',
                    'radial-gradient(circle at 92% 16%, rgba(225, 29, 72, 0.22), transparent 60%), linear-gradient(135deg, #23112B 0%, #3F162B 100%)',
                  ]
                : [
                    'radial-gradient(circle at 92% 16%, rgba(225, 192, 123, 0.28), transparent 60%), linear-gradient(135deg, #381B68 0%, #3E1F63 100%)',
                    'radial-gradient(circle at 92% 16%, rgba(5, 150, 105, 0.26), transparent 60%), linear-gradient(135deg, #28104F 0%, #1F234B 100%)',
                    'radial-gradient(circle at 92% 16%, rgba(225, 192, 123, 0.26), transparent 60%), linear-gradient(135deg, #381B68 0%, #4A3528 100%)',
                    'radial-gradient(circle at 92% 16%, rgba(132, 96, 184, 0.34), transparent 60%), linear-gradient(135deg, #381B68 0%, #572F95 100%)',
                    'radial-gradient(circle at 92% 16%, rgba(56, 189, 248, 0.22), transparent 60%), linear-gradient(135deg, #28104F 0%, #12213F 100%)',
                    'radial-gradient(circle at 92% 16%, rgba(225, 192, 123, 0.24), transparent 60%), linear-gradient(135deg, #28104F 0%, #381B68 100%)',
                  ];
            return (
              <Link
                key={q.title}
                to={q.to}
                style={{ backgroundImage: mixedStyles[idx % mixedStyles.length] }}
                className="group flex items-start gap-3.5 rounded-2xl border border-[#572F95]/45 p-4 text-white shadow-md transition-all hover:-translate-y-0.5 hover:border-[#E1C07B]/60 hover:shadow-lg"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/12 text-[#E1C07B] ring-1 ring-[#E1C07B]/35 shadow-xs">
                  <q.icon className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#E1C07B]">
                      {q.code}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-[#E1C07B]/80 transition-transform group-hover:translate-x-0.5 group-hover:text-[#E1C07B]" />
                  </div>
                  <h3 className="mt-0.5 text-sm font-bold text-white">{q.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-purple-100/80">{q.desc}</p>
                </div>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Bottom System Highlights */}
      <div
        className={`grid gap-2.5 rounded-2xl border p-3.5 sm:grid-cols-2 lg:grid-cols-4 ${
          uiTheme === 'v1' ? 'border-[#4A265A] bg-[#23112B]/95' : 'border-border bg-surface/90'
        }`}
      >
        {[
          { label: 'GST & HSN Compliant', icon: CheckCircle2 },
          { label: 'Gap-Free Bill Numbering', icon: CheckCircle2 },
          { label: 'Real-Time Stock Sync', icon: CheckCircle2 },
          { label: 'Strict Company Isolation', icon: ShieldCheck },
        ].map((item) => (
          <div
            key={item.label}
            className={`flex items-center gap-2 rounded-xl px-3 py-2 font-mono text-[11px] font-semibold ${
              uiTheme === 'v1' ? 'bg-[#331A3F] text-white' : 'bg-zebra text-ink'
            }`}
          >
            <item.icon className={`h-4 w-4 shrink-0 ${uiTheme === 'v1' ? 'text-[#E5B869]' : 'text-success'}`} />
            <span>{item.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
