import React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { loginSchema } from '@ubi/shared';
import type { LoginInput } from '@ubi/shared';
import { apiFetch } from '../lib/api';
import { Button, Card, Input } from '../components/ui';

export function LoginPage() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [serverErr, setServerErr] = React.useState<string | null>(null);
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
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-bg p-4">
      <div className="w-full max-w-md space-y-4">
        <div className="text-center">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-navy text-lg font-bold text-white">
            UBI
          </div>
          <h1 className="mt-3 text-xl font-bold text-ink">Unified Billing &amp; Inventory</h1>
          <p className="text-xs text-muted">Sri Angalamman Fittings · Sri Bhagavathi Fittings</p>
        </div>

        <Card title="Sign in">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {serverErr && (
              <div className="rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger" role="alert">
                {serverErr}
              </div>
            )}
            <Input
              label="Gmail Address"
              type="email"
              autoComplete="email"
              autoFocus
              placeholder="owner@gmail.com"
              error={errors.email?.message}
              {...register('email')}
            />
            <Input
              label="Password"
              type="password"
              autoComplete="current-password"
              error={errors.password?.message}
              {...register('password')}
            />
            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? 'Signing in...' : 'Sign In'}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
