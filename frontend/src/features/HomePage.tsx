// # Home Landing Page (company-tailored hero banner, company profile info, quick actions, Bricolage Grotesque + IBM Plex Mono)
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { formatDate } from '@ubi/shared';
import {
  Archive,
  ArrowRight,
  BarChart3,
  BookOpen,
  Boxes,
  Building2,
  Factory,
  MapPin,
  Package,
  Phone,
  Plus,
  Receipt,
  ShoppingCart,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { CompanyProfileDto, MeDto } from '../lib/types';

export function HomePage() {
  const { t } = useTranslation();
  const nav = useNavigate();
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
  const companyBio = isBhagavathi
    ? 'Supplying welding consumables, heavy hardware, and agricultural fittings across Salem & Tamil Nadu with GST-compliant invoicing and supplier tracking.'
    : 'Manufacturing & wholesaling two-wheeler bumpers, crash guards, backrest sets, and spares with real-time production, stock, and dealer billing.';
  const heroImg = isBhagavathi ? '/banner-bhagavathi.jpg' : '/home-angalamman.jpg';

  const quickLinks = isBhagavathi
    ? [
        {
          title: 'Hardware & Tax Billing',
          code: 'SALES / GST',
          shortcut: 'Alt + 1',
          desc: 'Issue hardware & GST invoices, estimates, and print A4/Half-A4 bills.',
          to: '/sales?new=1',
          icon: Receipt,
          iconCls: 'bg-[#059669] text-white',
          cardTint: 'hover:border-[#059669]/45',
        },
        {
          title: 'Supplier Purchase Entry',
          code: 'PURCHASE',
          shortcut: 'Alt + 2',
          desc: 'Log supplier hardware & welding bills, freight, and payment settlements.',
          to: '/purchases?new=1',
          icon: ShoppingCart,
          iconCls: 'bg-[#572F95] text-white',
          cardTint: 'hover:border-[#572F95]/45',
        },
        {
          title: 'Hardware Stock & Ledger',
          code: 'INVENTORY',
          shortcut: 'Alt + 3',
          desc: 'Check live warehouse quantities, low-stock alerts & stock adjustments.',
          to: '/inventory',
          icon: Boxes,
          iconCls: 'bg-[#B78D33] text-white',
          cardTint: 'hover:border-[#B78D33]/45',
        },
        {
          title: 'Product & HSN Catalog',
          code: 'PRODUCTS',
          shortcut: 'Alt + 5',
          desc: 'Browse hardware SKUs, HSN codes, GST slabs & dealer/retail rates.',
          to: '/items',
          icon: Package,
          iconCls: 'bg-[#28104F] text-[#E1C07B]',
          cardTint: 'hover:border-[#28104F]/45',
        },
        {
          title: 'Customers & Suppliers',
          code: 'LEDGERS',
          shortcut: 'Alt + 6',
          desc: 'Manage buyer/seller accounts, GSTINs, balances & party statements.',
          to: '/ledgers/new',
          icon: BookOpen,
          iconCls: 'bg-[#6D28D9] text-white',
          cardTint: 'hover:border-[#6D28D9]/45',
        },
        {
          title: 'Past Bills & FY Archive',
          code: 'ARCHIVE',
          shortcut: 'Alt + 9',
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
          shortcut: 'Alt + 1',
          desc: 'Create dealer GST invoices, delivery challans & copy previous bills.',
          to: '/sales?new=1',
          icon: Receipt,
          iconCls: 'bg-[#572F95] text-white',
          cardTint: 'hover:border-[#572F95]/45',
        },
        {
          title: 'Raw Material Purchases',
          code: 'PURCHASE',
          shortcut: 'Alt + 2',
          desc: 'Record electroplating, pipe & fastener supplier bills with auto-stock.',
          to: '/purchases?new=1',
          icon: ShoppingCart,
          iconCls: 'bg-[#059669] text-white',
          cardTint: 'hover:border-[#059669]/45',
        },
        {
          title: 'Production & Assembly',
          code: 'PRODUCTION',
          shortcut: 'Alt + 4',
          desc: 'Convert raw materials into finished bumpers, guards & track unit cost.',
          to: '/production',
          icon: Factory,
          iconCls: 'bg-[#28104F] text-[#E1C07B]',
          cardTint: 'hover:border-[#28104F]/45',
        },
        {
          title: 'Spares & Stock Ledger',
          code: 'INVENTORY',
          shortcut: 'Alt + 3',
          desc: 'Monitor finished goods & raw stock levels with full movement history.',
          to: '/inventory',
          icon: Boxes,
          iconCls: 'bg-[#B78D33] text-white',
          cardTint: 'hover:border-[#B78D33]/45',
        },
        {
          title: 'Dealers & Party Ledgers',
          code: 'LEDGERS',
          shortcut: 'Alt + 6',
          desc: 'Add two-wheeler dealers, check live CR/DR balances & statements.',
          to: '/ledgers/new',
          icon: BookOpen,
          iconCls: 'bg-[#6D28D9] text-white',
          cardTint: 'hover:border-[#6D28D9]/45',
        },
        {
          title: 'GST & TaxWise Reports',
          code: 'REPORTS',
          shortcut: 'Alt + 8',
          desc: 'Export GSTR summaries, HSN totals, sales & purchase registers.',
          to: '/reports',
          icon: BarChart3,
          iconCls: 'bg-[#1F234B] text-[#E1C07B]',
          cardTint: 'hover:border-[#1F234B]/45',
        },
      ];

  return (
    <div className="flex flex-col gap-4 lg:h-[calc(100dvh-74px)] lg:overflow-hidden">
      {/* Band 1: Seamless Full-Height Adaptive Hero Welcome Banner */}
      <div
        className={`relative min-h-[290px] flex-[1.5] overflow-hidden rounded-2xl border shadow-sm ${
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

        <div className="relative z-10 flex h-full max-w-2xl flex-col justify-center p-6 lg:px-8 lg:py-7">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <span
                className={`hero-welcome-reveal text-3xl font-extrabold tracking-tight sm:text-4xl ${
                  uiTheme === 'v1'
                    ? 'bg-gradient-to-r from-[#F6E082] via-[#E5B869] to-white bg-clip-text text-transparent'
                    : 'bg-gradient-to-r from-[#28104F] via-[#572F95] to-[#B78D33] bg-clip-text text-transparent'
                }`}
              >
                {t('home.welcomeBack')}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 font-mono text-xs font-medium ${
                  uiTheme === 'v1' ? 'text-purple-200/80' : 'text-muted'
                }`}
              >
                <span className="h-2 w-2 rounded-full bg-success" />
                {formatDate(new Date())}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className={`hero-welcome-title text-xl font-extrabold tracking-tight sm:text-2xl ${uiTheme === 'v1' ? 'text-white' : 'text-ink'}`}>
                {companyName}
              </h1>
            </div>

            <p className={`text-sm font-medium leading-relaxed ${uiTheme === 'v1' ? 'text-purple-100/85' : 'text-muted'}`}>
              {companyBio}
            </p>

            {/* Live Company Information Strip (plain text, no boxes) */}
            <div className="flex flex-col gap-1.5 pt-0.5 font-mono text-[11px]">
              {co?.gstin && (
                <span
                  className={`inline-flex items-center gap-1.5 font-semibold ${
                    uiTheme === 'v1' ? 'text-white/95' : 'text-ink'
                  }`}
                >
                  <Building2 className={`h-3.5 w-3.5 shrink-0 ${uiTheme === 'v1' ? 'text-[#E5B869]' : 'text-primary'}`} />
                  GSTIN: {co.gstin}
                </span>
              )}
              {co?.addressLines?.length ? (
                <span
                  className={`inline-flex items-center gap-1.5 ${
                    uiTheme === 'v1' ? 'text-purple-100/90' : 'text-ink/85'
                  }`}
                >
                  <MapPin className={`h-3.5 w-3.5 shrink-0 ${uiTheme === 'v1' ? 'text-[#E5B869]' : 'text-warning'}`} />
                  {co.addressLines.join(', ')}
                </span>
              ) : null}
              {co?.phones?.length ? (
                <span
                  className={`inline-flex items-center gap-1.5 ${
                    uiTheme === 'v1' ? 'text-purple-100/90' : 'text-ink/85'
                  }`}
                >
                  <Phone className={`h-3.5 w-3.5 shrink-0 ${uiTheme === 'v1' ? 'text-emerald-300' : 'text-success'}`} />
                  {co.phones[0]}
                </span>
              ) : null}
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => nav('/sales?new=1')}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold shadow-sm transition-all ${
                uiTheme === 'v1'
                  ? 'bg-[#E5B869] text-[#23112B] hover:bg-[#f0cb7f]'
                  : 'bg-primary text-white hover:bg-primary-hover'
              }`}
            >
              <Plus className={`h-4 w-4 ${uiTheme === 'v1' ? 'text-[#23112B]' : 'text-accent'}`} />
              <span>{t('home.newSalesBill')}</span>
              <ArrowRight className={`h-4 w-4 ${uiTheme === 'v1' ? 'text-[#23112B]' : 'text-accent'}`} />
            </button>
            <button
              type="button"
              onClick={() => nav('/reports')}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-5 py-2.5 text-sm font-semibold shadow-2xs transition-colors ${
                uiTheme === 'v1'
                  ? 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                  : 'border-border bg-white/95 text-ink hover:bg-zebra'
              }`}
            >
              <BarChart3 className={`h-4 w-4 ${uiTheme === 'v1' ? 'text-[#E5B869]' : 'text-primary'}`} />
              <span>{t('home.reports')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Band 2: Proportional 3×2 Quick Workspace Grid */}
      <div className="flex min-h-0 flex-[1.15] flex-col">
        <div className="mb-2 flex shrink-0 items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#28104F]">
            {isBhagavathi ? 'Bhagavathi' : 'Angalamman'} {t('home.quickWorkspace')}
          </h2>
          <span className="font-mono text-[10.5px] font-medium text-muted">{t('home.selectModule')}</span>
        </div>
        <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:grid-rows-2">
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
                <button
                  key={q.title}
                  type="button"
                  onClick={() => nav(q.to)}
                  className={`group flex h-full w-full cursor-pointer items-center gap-3.5 rounded-2xl border bg-gradient-to-br p-4 text-left shadow-2xs transition-all hover:-translate-y-0.5 hover:shadow-md ${lightTints[idx % lightTints.length]}`}
                >
                  <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl shadow-xs ${q.iconCls}`}>
                    <q.icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                        {q.code}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <kbd className="rounded border border-border bg-zebra px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-ink">
                          {q.shortcut}
                        </kbd>
                        <ArrowRight className="h-3.5 w-3.5 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                      </div>
                    </div>
                    <h3 className="mt-1 text-[15px] font-bold text-ink group-hover:text-primary">{q.title}</h3>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted">{q.desc}</p>
                  </div>
                </button>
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
              <button
                key={q.title}
                type="button"
                onClick={() => nav(q.to)}
                style={{ backgroundImage: mixedStyles[idx % mixedStyles.length] }}
                className="group flex h-full w-full cursor-pointer items-center gap-3.5 rounded-2xl border border-[#572F95]/45 p-4 text-left text-white shadow-md transition-all hover:-translate-y-0.5 hover:border-[#E1C07B]/60 hover:shadow-lg"
              >
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/12 text-[#E1C07B] ring-1 ring-[#E1C07B]/35 shadow-xs">
                  <q.icon className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#E1C07B]">
                      {q.code}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <kbd className="rounded border border-[#E1C07B]/35 bg-white/10 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-[#E1C07B]">
                        {q.shortcut}
                      </kbd>
                      <ArrowRight className="h-3.5 w-3.5 text-[#E1C07B]/80 transition-transform group-hover:translate-x-0.5 group-hover:text-[#E1C07B]" />
                    </div>
                  </div>
                  <h3 className="mt-1 text-[15px] font-bold text-white">{q.title}</h3>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-purple-100/80">{q.desc}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
