import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Check } from 'lucide-react';
import type { CompanyCode } from '@ubi/shared';
import { apiFetch } from '../lib/api';
import type { CompanySummaryDto } from '../lib/types';

export function CompanySelectPage() {
  const nav = useNavigate();
  const qc = useQueryClient();

  const [selected, setSelected] = React.useState<CompanyCode>('ANGALAMMAN');
  const [hovered, setHovered] = React.useState<CompanyCode | null>(null);
  const [stampKey, setStampKey] = React.useState(0);
  const [showCurtain, setShowCurtain] = React.useState(true);
  const [exiting, setExiting] = React.useState<CompanyCode | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);

  const parallaxRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const cardLeftRef = React.useRef<HTMLButtonElement>(null);
  const cardRightRef = React.useRef<HTMLButtonElement>(null);
  const glideRef = React.useRef<HTMLDivElement>(null);

  const q = useQuery({
    queryKey: ['companies'],
    queryFn: () =>
      apiFetch<{ companies: CompanySummaryDto[]; lastCompany: CompanyCode | null; selected: CompanyCode | null }>(
        '/companies',
      ),
  });

  // Dual-Company Split Reveal curtain on entry (after Sign In)
  React.useEffect(() => {
    const t = setTimeout(() => setShowCurtain(false), 1650);
    return () => clearTimeout(t);
  }, []);

  const initializedRef = React.useRef(false);
  React.useEffect(() => {
    if (!q.data || initializedRef.current) return;
    initializedRef.current = true;
    const initial = q.data.selected ?? q.data.lastCompany ?? 'ANGALAMMAN';
    setSelected(initial);
  }, [q.data]);

  // #17 Spring-Physics Selection Glide positioning
  const updateGlide = React.useCallback(() => {
    const target = selected === 'ANGALAMMAN' ? cardLeftRef.current : cardRightRef.current;
    const frame = glideRef.current;
    if (!target || !frame) return;
    frame.style.width = `${target.offsetWidth}px`;
    frame.style.height = `${target.offsetHeight}px`;
    frame.style.transform = `translate3d(${target.offsetLeft}px, ${target.offsetTop}px, 0)`;
  }, [selected]);

  React.useEffect(() => {
    updateGlide();
    window.addEventListener('resize', updateGlide);
    return () => window.removeEventListener('resize', updateGlide);
  }, [updateGlide, q.data]);

  // #19 Parallax Dual-World Camera Pan
  React.useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!parallaxRef.current) return;
      const nx = (e.clientX / window.innerWidth - 0.5) * 2;
      const ny = (e.clientY / window.innerHeight - 0.5) * 2;
      parallaxRef.current.style.transform = `translate3d(${-nx * 14}px, ${-ny * 10}px, 0)`;
    };
    window.addEventListener('mousemove', onMove);
    return () => window.removeEventListener('mousemove', onMove);
  }, []);

  // #6 Live Arc-Welding Spark Shower & #9 Rising Forge Embers (above background)
  React.useEffect(() => {
    const canvas = canvasRef.current;
    const world = parallaxRef.current;
    if (!canvas || !world) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    const sparks: { x: number; y: number; vx: number; vy: number; life: number; decay: number; size: number }[] = [];
    const embers: { x: number; y: number; vx: number; vy: number; life: number; decay: number; r: number }[] = [];

    const resize = () => {
      canvas.width = world.clientWidth || window.innerWidth;
      canvas.height = world.clientHeight || window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const tick = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // #6 Sparks
      const isRight = selected === 'BHAGAVATHI';
      if (Math.random() < (isRight ? 0.65 : 0.35)) {
        const ox = canvas.width * 0.72;
        const oy = canvas.height * 0.64;
        const count = isRight ? 5 : 2;
        for (let i = 0; i < count; i++) {
          const angle = -Math.PI * 0.15 - Math.random() * Math.PI * 0.85;
          const speed = 2.4 + Math.random() * 5.8;
          sparks.push({
            x: ox + (Math.random() - 0.5) * 8,
            y: oy + (Math.random() - 0.5) * 6,
            vx: Math.cos(angle) * speed * (Math.random() > 0.35 ? 1 : -1),
            vy: Math.sin(angle) * speed - 1.2,
            life: 1,
            decay: 0.018 + Math.random() * 0.025,
            size: 1.4 + Math.random() * 1.8,
          });
        }
      }

      const benchY = canvas.height * 0.73;
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i]!;
        const px = s.x;
        const py = s.y;
        s.x += s.vx;
        s.y += s.vy;
        s.vy += 0.22;
        if (s.y > benchY && s.vy > 0) {
          s.y = benchY;
          s.vy *= -0.42;
          s.vx *= 0.78;
        }
        s.life -= s.decay;
        if (s.life <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(s.x, s.y);
        ctx.strokeStyle = s.life > 0.6 ? `rgba(254, 249, 195, ${s.life})` : `rgba(249, 115, 22, ${s.life})`;
        ctx.lineWidth = s.size;
        ctx.lineCap = 'round';
        ctx.stroke();
      }

      // #9 Rising Forge Embers
      if (embers.length < 36 && Math.random() < 0.35) {
        embers.push({
          x: canvas.width * (0.52 + Math.random() * 0.46),
          y: canvas.height * (0.65 + Math.random() * 0.32),
          vx: (Math.random() - 0.5) * 0.6,
          vy: -(0.5 + Math.random() * 1.1),
          life: 1,
          decay: 0.004 + Math.random() * 0.006,
          r: 1.5 + Math.random() * 2.4,
        });
      }
      for (let i = embers.length - 1; i >= 0; i--) {
        const e = embers[i]!;
        e.x += e.vx + Math.sin(e.y * 0.025) * 0.35;
        e.y += e.vy;
        e.life -= e.decay;
        if (e.life <= 0 || e.y < 0) {
          embers.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(251, 146, 60, ${e.life * 0.85})`;
        ctx.shadowColor = '#f97316';
        ctx.shadowBlur = 8;
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [selected]);

  function handleSelectCard(code: CompanyCode) {
    if (selected !== code) {
      setSelected(code);
      setStampKey((k) => k + 1);
    }
  }

  async function enter(code: CompanyCode) {
    if (busy) return;
    setBusy(true);
    setErr(null);
    setExiting(code);
    try {
      await Promise.all([
        apiFetch(`/companies/${code}/select`, { method: 'POST' }),
        new Promise((r) => setTimeout(r, 550)),
      ]);
      await qc.invalidateQueries({ queryKey: ['me'] });
      await qc.invalidateQueries({ queryKey: ['company'] });
      nav('/', { replace: true });
    } catch (e) {
      setExiting(null);
      setErr(e instanceof Error ? e.message : 'Could not select company');
      setBusy(false);
    }
  }

  const isLeft = selected === 'ANGALAMMAN';
  const showHeadlights = isLeft || hovered === 'ANGALAMMAN';
  const showArcActive = !isLeft || hovered === 'BHAGAVATHI';
  const angalamman = q.data?.companies.find((c) => c.code === 'ANGALAMMAN');
  const bhagavathi = q.data?.companies.find((c) => c.code === 'BHAGAVATHI');

  return (
    <div className="relative h-screen w-full overflow-hidden bg-[#060a14] text-white select-none">
      {/* Dual-Company Split Reveal Curtain (runs after Sign In) */}
      {showCurtain && (
        <div className="pointer-events-none fixed inset-0 z-50">
          <div className="split-panel-left">
            <div className="text-right">
              <div className="text-xs font-semibold uppercase tracking-widest text-blue-400">Company 001</div>
              <div className="text-lg font-bold text-white">Sri Angalamman Fittings</div>
            </div>
          </div>
          <div className="split-panel-right">
            <div className="text-left">
              <div className="text-xs font-semibold uppercase tracking-widest text-amber-400">Company 002</div>
              <div className="text-lg font-bold text-white">Sri Bhagavathi Fittings</div>
            </div>
          </div>
        </div>
      )}

      {/* #19 Parallax World (Background Photo + Aligned Animation Layers Above Background) */}
      <div
        ref={parallaxRef}
        className="fixed -inset-6 z-0 will-change-transform transition-transform duration-100 ease-out"
      >
        <div
          className="h-full w-full bg-cover bg-center bg-no-repeat"
          style={{ backgroundImage: "url('/select-company-bg.jpg')" }}
        />

        {/* #1 Headlight High-Beam Sweep */}
        <div className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ${showHeadlights ? 'opacity-100' : 'opacity-0'}`}>
          <div className="hl-cone hl-cone-tvs" />
          <div className="hl-cone hl-cone-hero" />
          <div className="hl-flare hl-flare-tvs" />
          <div className="hl-flare hl-flare-hero" />
        </div>

        {/* #3 Rolling Asphalt Motion Blur */}
        <div className={`asphalt-layer pointer-events-none absolute left-0 bottom-0 w-1/2 h-[28%] overflow-hidden transition-opacity duration-500 ${isLeft ? 'opacity-100' : 'opacity-40'}`}>
          <div className="speed-streak" style={{ bottom: '18%', width: '180px', animationDelay: '0s' }} />
          <div className="speed-streak" style={{ bottom: '34%', width: '240px', animationDelay: '0.45s', animationDuration: '1.2s' }} />
          <div className="speed-streak" style={{ bottom: '52%', width: '150px', animationDelay: '0.85s', animationDuration: '1.55s' }} />
          <div className="speed-streak" style={{ bottom: '70%', width: '210px', animationDelay: '0.2s', animationDuration: '1.35s' }} />
        </div>

        {/* #5 Exhaust Heat-Haze Drift */}
        <div className={`pointer-events-none absolute left-[4%] bottom-[8%] w-[34%] h-[28%] transition-opacity duration-500 ${isLeft ? 'opacity-100' : 'opacity-50'}`}>
          <div className="haze-wisp" style={{ left: '10%', bottom: '10%', width: '110px', height: '48px', animationDelay: '0s' }} />
          <div className="haze-wisp" style={{ left: '38%', bottom: '18%', width: '130px', height: '54px', animationDelay: '1.5s' }} />
          <div className="haze-wisp" style={{ left: '22%', bottom: '5%', width: '95px', height: '42px', animationDelay: '2.8s' }} />
        </div>

        {/* #7 Molten Metal Cooling Pulse */}
        <div className="molten-beam" />

        {/* #8 Electric Arc Flash Illumination */}
        <div className={`arc-flash-layer ${showArcActive ? 'arc-flash-active' : ''}`} />

        {/* #6 Arc-Welding Sparks + #9 Rising Forge Embers */}
        <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" />
      </div>

      {/* #15 Split-Screen Color Spotlight */}
      <div className={`spotlight-half left-0 ${!isLeft ? 'spotlight-active' : ''}`} />
      <div className={`spotlight-half right-0 ${isLeft ? 'spotlight-active' : ''}`} />

      {/* Center Radial Vignette */}
      <div className="select-center-vignette pointer-events-none fixed inset-0 z-[3]" />

      {/* Centered Select Company UI */}
      <main className="relative z-10 flex h-screen w-full items-center justify-center px-4 py-6">
        <section className="w-full max-w-[580px] flex flex-col items-center">
          {/* #12 Magnetic Compass Tilt & #13 Molten Brass Cast Reveal SBF Monogram */}
          <div className="sbf-stage mb-4 flex h-28 w-28 items-center justify-center">
            <div className={`sbf-badge-core ${isLeft ? 'sbf-tilt-left' : 'sbf-tilt-right'}`}>
              <svg viewBox="0 0 120 120" className="h-full w-full sbf-cast-clip" aria-label="SBF 3D Burnished Gold Monogram">
                <defs>
                  <linearGradient id="sbfBurnishedGold" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#fef3c7" />
                    <stop offset="28%" stopColor="#e5b84b" />
                    <stop offset="55%" stopColor="#b48120" />
                    <stop offset="82%" stopColor="#f6e082" />
                    <stop offset="100%" stopColor="#7c5310" />
                  </linearGradient>
                  <linearGradient id="sbfSheenGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
                    <stop offset="50%" stopColor="#ffffff" stopOpacity="0.78" />
                    <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                  </linearGradient>
                  <clipPath id="sbfClip">
                    <circle cx="60" cy="60" r="54" />
                  </clipPath>
                </defs>
                <circle cx="60" cy="60" r="54" fill="none" stroke="#d4af37" strokeWidth="1.4" strokeDasharray="22 5 6 5" opacity="0.88" />
                <circle cx="60" cy="60" r="49" fill="none" stroke="#f6e082" strokeWidth="0.7" strokeDasharray="4 4" opacity="0.55" />
                <g fill="url(#sbfBurnishedGold)" stroke="#5c3d08" strokeWidth="1.1" strokeLinejoin="round">
                  <path d="M44,30 C28,36 22,49 27,59 C31,66 43,66 44,75 C45,84 36,90 28,84 L23,89 C34,98 51,92 50,74 C49,61 36,60 34,54 C32,48 37,40 46,36 Z" />
                  <path fillRule="evenodd" clipRule="evenodd" d="M60,10 L69,21 L69,46 C75,47 79,52 77,58 C75,62 71,63 68,64 C75,66 79,73 77,82 C75,92 67,98 60,109 L51,98 L51,21 Z M58,27 L58,56 C64,56 68,53 68,48 C68,41 64,33 58,27 Z M58,66 L58,94 C64,90 68,84 68,78 C68,71 64,67 58,66 Z" />
                  <path d="M77,30 C92,36 98,50 96,60 L88,58 C89,50 85,41 77,37 Z M76,30 L84,34 L84,91 L76,94 L76,30 Z M82,63 L96,63 L94,71 L82,71 Z" />
                </g>
                <g clipPath="url(#sbfClip)">
                  <rect className="sbf-sheen" x="0" y="0" width="34" height="120" fill="url(#sbfSheenGrad)" />
                </g>
              </svg>
            </div>
          </div>

          <h1 className="text-[26px] sm:text-[28px] font-bold text-white tracking-tight text-center leading-tight drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)]">
            Select Company
          </h1>
          <p className="text-[13px] text-slate-300 text-center mt-1.5 mb-6 max-w-[460px] drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
            Each company has its own ledgers, items, stock, and bill series (BR-02).
          </p>

          {err && <div className="mb-3 rounded-lg bg-danger/90 px-3 py-1.5 text-xs text-white">{err}</div>}

          {/* Two Company Cards + #17 Spring-Physics Selection Glide */}
          <div className="relative w-full grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div ref={glideRef} className={`spring-glide-frame ${!isLeft ? 'spring-glide-right' : ''}`} />

            <button
              ref={cardLeftRef}
              type="button"
              onClick={() => handleSelectCard('ANGALAMMAN')}
              onDoubleClick={() => enter('ANGALAMMAN')}
              onMouseEnter={() => setHovered('ANGALAMMAN')}
              onMouseLeave={() => setHovered(null)}
              className="relative z-10 w-full text-left bg-white/[0.96] rounded-[12px] p-5 border border-[#e2e8f0] shadow-[0_12px_30px_rgba(0,0,0,0.38)] cursor-pointer focus:outline-none"
            >
              <div className="flex items-start justify-between mb-4">
                <div className="w-10 h-10 rounded-lg bg-[#2563eb] text-white flex items-center justify-center shadow-sm">
                  <Building2 className="w-5 h-5" />
                </div>
                {isLeft && (
                  <span key={`chk-l-${stampKey}`} className="ink-stamped w-6 h-6 rounded-full border-2 border-[#f59e0b] text-[#f59e0b] flex items-center justify-center">
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </span>
                )}
              </div>
              <h2 className="text-[15px] font-bold text-[#0f172a] leading-snug">
                {angalamman?.name ?? 'Sri Angalamman Fittings'}
              </h2>
              
            </button>

            <button
              ref={cardRightRef}
              type="button"
              onClick={() => handleSelectCard('BHAGAVATHI')}
              onDoubleClick={() => enter('BHAGAVATHI')}
              onMouseEnter={() => setHovered('BHAGAVATHI')}
              onMouseLeave={() => setHovered(null)}
              className="relative z-10 w-full text-left bg-white/[0.96] rounded-[12px] p-5 border border-[#e2e8f0] shadow-[0_12px_30px_rgba(0,0,0,0.38)] cursor-pointer focus:outline-none"
            >
              <div className="flex items-start justify-between mb-4">
                <div className="w-10 h-10 rounded-lg bg-[#0d9488] text-white flex items-center justify-center shadow-sm">
                  <Building2 className="w-5 h-5" />
                </div>
                {!isLeft && (
                  <span key={`chk-r-${stampKey}`} className="ink-stamped w-6 h-6 rounded-full border-2 border-[#0d9488] text-[#0d9488] flex items-center justify-center">
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </span>
                )}
              </div>
              <h2 className="text-[15px] font-bold text-[#0f172a] leading-snug">
                {bhagavathi?.name ?? 'Sri Bhagavathi Fittings'}
              </h2>
             
            </button>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => enter(selected)}
            className="mt-6 min-w-[180px] px-8 py-2.5 rounded-[8px] bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-[14px] font-semibold shadow-[0_8px_24px_rgba(37,99,235,0.45)] cursor-pointer focus:outline-none transition disabled:opacity-60"
          >
            {busy ? 'Opening…' : 'Login / Enter'}
          </button>
        </section>
      </main>

      {/* Minimal Floating Loading Transition (no outer box, dimmed backdrop so bg art stays visible) */}
      {exiting && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#190B20]/60 backdrop-blur-[3px] animate-fade-up">
          <div className="w-full max-w-xs px-6 text-center">
            <div className="relative mx-auto mb-4 flex h-14 w-14 items-center justify-center">
              <span className="absolute inset-0 rounded-full border-2 border-[#E1C07B]/20 border-t-[#E1C07B] animate-spin" />
              <span className="absolute inset-1.5 rounded-full border border-[#8460B8]/45 border-b-[#E1C07B]/80 animate-[spin_1.6s_linear_infinite_reverse]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#E1C07B] shadow-[0_0_12px_#E1C07B]" />
            </div>
            <div className="font-mono text-[11px] font-semibold uppercase tracking-widest text-[#E1C07B]">
              Loading Workspace…
            </div>
            <h2 className="mt-1 text-xl font-bold text-white drop-shadow">
              {exiting === 'ANGALAMMAN' ? 'Sri Angalamman Fittings' : 'Sri Bhagavathi Fittings'}
            </h2>
            <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
              <div className="h-full w-2/3 rounded-full bg-gradient-to-r from-[#572F95] via-[#E1C07B] to-[#572F95] animate-[pulse_1s_ease-in-out_infinite]" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
