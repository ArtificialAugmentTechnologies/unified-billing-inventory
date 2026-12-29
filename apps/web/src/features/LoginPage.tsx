import React from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { loginSchema } from '@ubi/shared';
import type { LoginInput } from '@ubi/shared';
import { apiFetch } from '../lib/api';
import { Input } from '../components/ui';

/** #6: Warm Depth-of-Field Floating Gold Dust, Rising Embers & Subtle LAN Links. */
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
    let embers: { x: number; y: number; vx: number; vy: number; r: number; blur: number; alpha: number; phase: number }[] = [];

    const init = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      const count = Math.min(48, Math.floor((canvas.width * canvas.height) / 26000));
      particles = Array.from({ length: count }, () => ({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        vx: (Math.random() - 0.5) * 0.4,
        vy: (Math.random() - 0.5) * 0.4,
        r: Math.random() * 1.6 + 0.9,
        isGold: Math.random() > 0.45,
      }));

      // Depth-of-field bokeh gold dust & rising sparks/embers
      const emberCount = Math.min(42, Math.floor((canvas.width * canvas.height) / 28000));
      embers = Array.from({ length: emberCount }, () => ({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        vx: (Math.random() - 0.5) * 0.25,
        vy: -(0.22 + Math.random() * 0.55),
        r: Math.random() > 0.72 ? 3.5 + Math.random() * 4.5 : 1.2 + Math.random() * 1.8,
        blur: Math.random() > 0.72 ? 6 : 1,
        alpha: 0.2 + Math.random() * 0.45,
        phase: Math.random() * Math.PI * 2,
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

      // Floating gold dust & warm depth-of-field rising sparks
      for (const em of embers) {
        em.phase += 0.02;
        em.x += em.vx + Math.sin(em.phase) * 0.18;
        em.y += em.vy;
        if (em.y < -16) {
          em.y = canvas.height + 16;
          em.x = Math.random() * canvas.width;
        }
        if (em.x < -16) em.x = canvas.width + 16;
        if (em.x > canvas.width + 16) em.x = -16;

        ctx.save();
        const grad = ctx.createRadialGradient(em.x, em.y, 0, em.x, em.y, em.r * (em.blur > 2 ? 2.2 : 1.6));
        grad.addColorStop(0, `rgba(246, 224, 130, ${em.alpha})`);
        grad.addColorStop(0.5, `rgba(229, 184, 105, ${em.alpha * 0.45})`);
        grad.addColorStop(1, 'rgba(229, 184, 105, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(em.x, em.y, em.r * (em.blur > 2 ? 2.2 : 1.6), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i]!;
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0 || p.x > canvas.width) p.vx *= -1;
        if (p.y < 0 || p.y > canvas.height) p.vy *= -1;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.isGold ? 'rgba(245, 180, 65, 0.55)' : 'rgba(96, 165, 250, 0.45)';
        ctx.fill();

        for (let j = i + 1; j < particles.length; j++) {
          const q = particles[j]!;
          const dist = Math.hypot(p.x - q.x, p.y - q.y);
          if (dist < 130) {
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.strokeStyle = `rgba(148, 163, 184, ${0.12 * (1 - dist / 130)})`;
            ctx.lineWidth = 0.7;
            ctx.stroke();
          }
        }

        if (mouse.x !== null && mouse.y !== null) {
          const md = Math.hypot(p.x - mouse.x, p.y - mouse.y);
          if (md < mouse.radius) {
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(mouse.x, mouse.y);
            ctx.strokeStyle = `rgba(245, 180, 65, ${0.28 * (1 - md / mouse.radius)})`;
            ctx.lineWidth = 0.85;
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
      <div className="relative z-10 flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border border-amber-400/40 bg-[#050a14] p-2.5 shadow-[0_0_28px_rgba(245,180,65,0.28)]">
        <img
          src="/sbf-logo.jpg"
          alt="Sri Bhagavathi Fittings & Sri Angalamman Fittings"
          className="h-full w-full object-contain mix-blend-lighten"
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
  const [showPassword, setShowPassword] = React.useState(false);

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

      {/* #6: Warm Floating Gold Dust, Rising Embers & LAN Links */}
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

        {/* #4: Animated Border Beam + #5 Staggered Dark Frosted Card + #10 Error Shake */}
        <div className="stagger-card w-full">
          <div key={shakeKey} className={`card-beam-wrapper w-full ${shakeKey > 0 ? 'shake-error' : ''}`}>
            <div className="card-beam-spinner" />
            <div className="relative z-10 rounded-[14px] border border-white/10 bg-[#0e1324]/90 p-6 text-white shadow-2xl backdrop-blur-xl">
              <div className="mb-4">
                <h2 className="text-base font-bold text-white">Sign in to your shop</h2>
                <p className="text-xs text-slate-300/80">Enter your authorised Gmail and password to continue</p>
              </div>

              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                {serverErr && (
                  <div className="rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200" role="alert">
                    {serverErr}
                  </div>
                )}
                <div className="stagger-field-1 [&_label]:!text-slate-200">
                  <Input
                    label="Gmail"
                    type="email"
                    autoComplete="email"
                    autoFocus
                    placeholder="Gmail"
                    className="!border-white/15 !bg-[#151b30]/90 !text-white placeholder:!text-slate-400 focus:!border-[#7E22CE]"
                    error={errors.email?.message}
                    {...register('email')}
                  />
                </div>
                <div className="stagger-field-2 flex flex-col gap-1">
                  <label htmlFor="inp-password" className="text-xs font-medium text-slate-200">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="inp-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      className={`login-dark-password w-full rounded-md border !border-white/15 !bg-[#151b30]/90 px-2.5 py-1.5 pr-10 text-sm !text-white placeholder:!text-slate-400 focus:!border-[#7E22CE] focus:outline-none ${
                        errors.password ? '!border-danger' : ''
                      }`}
                      {...register('password')}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      title={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-[#E1C07B] hover:text-white transition-colors cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {errors.password?.message && (
                    <span className="text-xs text-danger">{errors.password.message}</span>
                  )}
                </div>
                <div className="stagger-btn">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="relative w-full overflow-hidden rounded-lg bg-gradient-to-r from-[#6D28D9] to-[#572F95] py-2.5 text-sm font-semibold text-white shadow-lg transition-all hover:brightness-110 cursor-pointer disabled:opacity-50"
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
