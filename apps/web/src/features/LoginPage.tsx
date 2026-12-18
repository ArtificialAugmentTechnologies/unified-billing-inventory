import React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { loginSchema } from '@ubi/shared';
import type { LoginInput } from '@ubi/shared';
import { apiFetch } from '../lib/api';
import { Input } from '../components/ui';

/** #6: Interactive LAN Particle Network (gold & blue nodes + mouse links). */
function LanParticleCanvas() {
  const ref = React.useRef<HTMLCanvasElement>(null);

  React.useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    const mouse: { x: number | null; y: number | null; radius: number } = { x: null, y: null, radius: 140 };
    let particles: { x: number; y: number; vx: number; vy: number; r: number; isGold: boolean }[] = [];

    const init = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      const count = Math.min(75, Math.floor((canvas.width * canvas.height) / 17000));
      particles = Array.from({ length: count }, () => ({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        vx: (Math.random() - 0.5) * 0.55,
        vy: (Math.random() - 0.5) * 0.55,
        r: Math.random() * 1.8 + 1,
        isGold: Math.random() > 0.72,
      }));
    };
    init();

    const onMove = (e: MouseEvent) => {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
    };
    const onOut = () => {
      mouse.x = null;
      mouse.y = null;
    };
    window.addEventListener('resize', init);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseout', onOut);

    const tick = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i]!;
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0 || p.x > canvas.width) p.vx *= -1;
        if (p.y < 0 || p.y > canvas.height) p.vy *= -1;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.isGold ? 'rgba(245, 180, 65, 0.65)' : 'rgba(96, 165, 250, 0.55)';
        ctx.fill();

        for (let j = i + 1; j < particles.length; j++) {
          const q = particles[j]!;
          const dist = Math.hypot(p.x - q.x, p.y - q.y);
          if (dist < 130) {
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.strokeStyle = `rgba(148, 163, 184, ${0.15 * (1 - dist / 130)})`;
            ctx.lineWidth = 0.75;
            ctx.stroke();
          }
        }

        if (mouse.x !== null && mouse.y !== null) {
          const md = Math.hypot(p.x - mouse.x, p.y - mouse.y);
          if (md < mouse.radius) {
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(mouse.x, mouse.y);
            ctx.strokeStyle = `rgba(245, 180, 65, ${0.32 * (1 - md / mouse.radius)})`;
            ctx.lineWidth = 0.9;
            ctx.stroke();
          }
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', init);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseout', onOut);
    };
  }, []);

  return <canvas ref={ref} className="pointer-events-none absolute inset-0 z-0" />;
}

/** #3: Stable SBF emblem in the center with rotating outer/inner gold halos & aura around it. */
function SbfStableLogo() {
  return (
    <div className="stagger-logo relative mx-auto mb-4 flex h-28 w-28 items-center justify-center">
      {/* Radial gold glow */}
      <div className="logo-glow pointer-events-none absolute -inset-5 rounded-full" />
      {/* Outer rotating dashed gold halo */}
      <div className="logo-outer-halo pointer-events-none absolute -inset-2.5 rounded-full" />
      {/* Inner counter-rotating dotted gold halo */}
      <div className="logo-inner-halo pointer-events-none absolute -inset-1 rounded-full" />
      {/* Stable SBF Logo */}
      <div className="relative z-10 h-24 w-24 overflow-hidden rounded-full border border-amber-400/40 bg-[#050a14] shadow-[0_0_28px_rgba(245,180,65,0.28)]">
        <img
          src="/sbf-logo.jpg"
          alt="Sri Bhagavathi Fittings & Sri Angalamman Fittings"
          className="h-full w-full scale-105 object-cover mix-blend-lighten"
        />
      </div>
    </div>
  );
}

export function LoginPage() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [serverErr, setServerErr] = React.useState<string | null>(null);
  const [shakeKey, setShakeKey] = React.useState(0);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({ resolver: zodResolver(loginSchema) });

  async function onSubmit(data: LoginInput) {
    setServerErr(null);
    try {
      await apiFetch('/auth/login', { method: 'POST', body: JSON.stringify(data) });
      await qc.invalidateQueries({ queryKey: ['me'] });
      nav('/select-company', { replace: true });
    } catch (e) {
      setServerErr(e instanceof Error ? e.message : 'Login failed');
      setShakeKey((k) => k + 1);
    }
  }

  return (
    <main className="stage-bg relative min-h-screen w-full flex items-center justify-center overflow-hidden px-4 text-white">
      {/* #1: Ambient Gold, Blue & Indigo Glow Orbs */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden z-0">
        <div className="orb orb-gold" />
        <div className="orb orb-blue" />
        <div className="orb orb-indigo" />
      </div>

      {/* #2: Blueprint / Hardware Grid Pulse */}
      <div className="grid-layer pointer-events-none absolute inset-0 overflow-hidden z-0">
        <div className="grid-beam-h blue" />
        <div className="grid-beam-h gold" />
        <div className="grid-beam-v blue" />
        <div className="grid-beam-v gold" />
      </div>

      {/* #6: Interactive LAN Particle Network */}
      <LanParticleCanvas />

      {/* Centered Login Container */}
      <section className="relative z-10 w-full max-w-[420px] flex flex-col items-center">
        <SbfStableLogo />

        <h1 className="stagger-title text-2xl font-bold text-white tracking-tight text-center leading-snug">
          Unified Billing &amp; Inventory
        </h1>
        <p className="stagger-subtitle text-[13px] text-slate-300 text-center mt-1 mb-6">
          Sri Angalamman Fittings &middot; Sri Bhagavathi Fittings, Salem
        </p>

        {/* #4: Animated Border Beam + #5 Staggered Card + #10 Error Shake */}
        <div className="stagger-card w-full">
          <div key={shakeKey} className={`card-beam-wrapper w-full ${shakeKey > 0 ? 'shake-error' : ''}`}>
            <div className="card-beam-spinner" />
            <div className="relative z-10 rounded-[14px] bg-white p-6 text-ink shadow-2xl">
              <div className="mb-4">
                <h2 className="text-base font-bold text-ink">Sign in to your shop</h2>
                <p className="text-xs text-muted">Enter your authorised Gmail and password to continue</p>
              </div>

              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                {serverErr && (
                  <div className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger" role="alert">
                    {serverErr}
                  </div>
                )}
                <div className="stagger-field-1">
                  <Input
                    label="Gmail"
                    type="email"
                    autoComplete="email"
                    autoFocus
                    placeholder="Gmail"
                    className="shop-input"
                    error={errors.email?.message}
                    {...register('email')}
                  />
                </div>
                <div className="stagger-field-2">
                  <Input
                    label="Password"
                    type="password"
                    autoComplete="current-password"
                    className="shop-input"
                    error={errors.password?.message}
                    {...register('password')}
                  />
                </div>
                <div className="stagger-btn">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="shop-submit-btn w-full rounded-lg bg-primary py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
                  >
                    <span className="btn-shimmer-overlay" />
                    <span className="relative z-10">{isSubmitting ? 'Signing in…' : 'Sign In'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
