import { createHash, randomBytes } from 'node:crypto';
import type { CompanyCode } from '@ubi/shared';
import { COMPANY_CODES } from '@ubi/shared';
import type { Env } from '../config';
import type { SystemDb } from '../db';
import type { SessionInfo } from '../types';

const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex');
const TOUCH_INTERVAL_MS = 60_000;

export class SessionService {
  private idleCache: { value: number; at: number } | undefined;

  constructor(
    private readonly db: SystemDb,
    private readonly env: Env,
  ) {}

  /** Session timeout is a stored setting (FR-A4), falling back to the env default. */
  async idleMinutes(): Promise<number> {
    const now = Date.now();
    if (this.idleCache && now - this.idleCache.at < 30_000) return this.idleCache.value;
    const row = await this.db.systemSetting.findUnique({ where: { key: 'sessionIdleMinutes' } });
    const v = typeof row?.value === 'number' && row.value > 0 ? row.value : this.env.SESSION_IDLE_MINUTES;
    this.idleCache = { value: v, at: now };
    return v;
  }

  async setIdleMinutes(minutes: number): Promise<void> {
    await this.db.systemSetting.upsert({
      where: { key: 'sessionIdleMinutes' },
      update: { value: minutes },
      create: { key: 'sessionIdleMinutes', value: minutes },
    });
    this.idleCache = undefined;
  }

  async create(accountId: string, selectedCompany: CompanyCode | null = null): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    const now = Date.now();
    await this.db.session.create({
      data: {
        id: sha256(token),
        accountId,
        selectedCompany,
        expiresAt: new Date(now + this.env.SESSION_ABSOLUTE_HOURS * 3600_000),
      },
    });
    return token;
  }

  async resolve(token: string): Promise<SessionInfo | null> {
    const id = sha256(token);
    const s = await this.db.session.findUnique({ where: { id }, include: { account: true } });
    if (!s) return null;
    const now = Date.now();
    const idleMs = (await this.idleMinutes()) * 60_000;
    if (s.expiresAt.getTime() < now || now - s.lastSeenAt.getTime() > idleMs) {
      await this.db.session.deleteMany({ where: { id } });
      return null;
    }
    if (now - s.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
      await this.db.session.update({ where: { id }, data: { lastSeenAt: new Date(now) } });
    }
    const sel = s.selectedCompany;
    return {
      id,
      accountId: s.accountId,
      email: s.account.email,
      selectedCompany: sel && (COMPANY_CODES as readonly string[]).includes(sel) ? (sel as CompanyCode) : null,
    };
  }

  async selectCompany(sessionId: string, accountId: string, code: CompanyCode): Promise<void> {
    await this.db.session.update({ where: { id: sessionId }, data: { selectedCompany: code } });
    await this.db.authAccount.update({ where: { id: accountId }, data: { lastCompany: code } });
  }

  async destroy(token: string): Promise<void> {
    await this.db.session.deleteMany({ where: { id: sha256(token) } });
  }

  async destroyAllFor(accountId: string, exceptId?: string): Promise<void> {
    await this.db.session.deleteMany({
      where: { accountId, ...(exceptId ? { id: { not: exceptId } } : {}) },
    });
  }

  async purgeExpired(): Promise<void> {
    await this.db.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  }
}
