import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

loadDotenv({ path: ['.env', '../.env'], quiet: true });
import { COMPANY_CODES } from '@ubi/shared';
import type { CompanyCode } from '@ubi/shared';

const url = z.string().url().or(z.string().startsWith('mysql'));

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DB_PROVIDER: z.enum(['mysql']).default('mysql'),
  PORT: z.coerce.number().int().default(4000),
  /** Bind address. In production set this to the shop LAN IP, never 0.0.0.0 on a public interface. */
  HOST: z.string().default('127.0.0.1'),
  /** Comma separated CIDRs allowed to reach the API. Default = loopback + private LAN ranges. */
  ALLOWED_CIDRS: z
    .string()
    .default('127.0.0.0/8,::1/128,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,fc00::/7,fe80::/10'),
  WEB_DIST: z.string().default('../frontend/dist'),
  LOG_LEVEL: z.string().default('info'),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  SESSION_IDLE_MINUTES: z.coerce.number().int().min(1).default(525_600),
  SESSION_ABSOLUTE_HOURS: z.coerce.number().int().min(1).default(8_760),
  LOCKOUT_MAX_ATTEMPTS: z.coerce.number().int().min(1).default(5),
  LOCKOUT_MINUTES: z.coerce.number().int().min(1).default(15),

  DATABASE_URL_SYSTEM: url,
  DATABASE_URL_ANGALAMMAN: url,
  DATABASE_URL_BHAGAVATHI: url,

  SEED_EMAIL: z.string().optional(),
  SEED_PASSWORD: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment: ${msg}`);
  }
  return parsed.data;
}

export function env(): Env {
  cached ??= loadEnv();
  return cached;
}

/** For tests only. */
export function resetEnvCache(): void {
  cached = undefined;
}

export interface CompanyUrls {
  url: string;
  directUrl: string;
}

export function companyUrls(code: CompanyCode, e: Env = env()): CompanyUrls {
  const map: Record<CompanyCode, CompanyUrls> = {
    ANGALAMMAN: { url: e.DATABASE_URL_ANGALAMMAN, directUrl: e.DATABASE_URL_ANGALAMMAN },
    BHAGAVATHI: { url: e.DATABASE_URL_BHAGAVATHI, directUrl: e.DATABASE_URL_BHAGAVATHI },
  };
  return map[code];
}

export function systemUrls(e: Env = env()): CompanyUrls {
  return { url: e.DATABASE_URL_SYSTEM, directUrl: e.DATABASE_URL_SYSTEM };
}

export const COMPANY_DEFAULTS: Record<CompanyCode, { name: string; chipColor: string }> = {
  ANGALAMMAN: { name: 'Sri Angalamman Fittings', chipColor: '#3B5BDB' },
  BHAGAVATHI: { name: 'Sri Bhagavathi Fittings', chipColor: '#0F8B8D' },
};

export { COMPANY_CODES };
