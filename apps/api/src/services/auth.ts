import argon2 from 'argon2';
import type { Env } from '../config';
import type { SystemDb } from '../db';
import { HttpError, unauthorized } from '../http';

const ARGON_OPTS = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export const hashPassword = (pw: string): Promise<string> => argon2.hash(pw, ARGON_OPTS);

export class AuthService {
  /** Used to equalise timing for unknown emails. */
  private dummyHash: Promise<string> | undefined;

  constructor(
    private readonly db: SystemDb,
    private readonly env: Env,
  ) {}

  async login(email: string, password: string): Promise<{ accountId: string; lastCompany: string | null }> {
    const acct = await this.db.authAccount.findUnique({ where: { email } });
    if (!acct) {
      this.dummyHash ??= hashPassword('dummy-password-for-timing');
      await argon2.verify(await this.dummyHash, password).catch(() => false);
      throw unauthorized('Invalid email or password');
    }
    const now = new Date();
    if (acct.lockedUntil && acct.lockedUntil > now) {
      const mins = Math.ceil((acct.lockedUntil.getTime() - now.getTime()) / 60_000);
      throw new HttpError(423, 'ACCOUNT_LOCKED', `Account locked after repeated failures. Try again in ${mins} minute(s).`);
    }
    const ok = await argon2.verify(acct.passwordHash, password).catch(() => false);
    if (!ok) {
      const attempts = acct.failedAttempts + 1;
      const lock = attempts >= this.env.LOCKOUT_MAX_ATTEMPTS;
      await this.db.authAccount.update({
        where: { id: acct.id },
        data: {
          failedAttempts: lock ? 0 : attempts,
          lockedUntil: lock ? new Date(now.getTime() + this.env.LOCKOUT_MINUTES * 60_000) : null,
        },
      });
      throw unauthorized('Invalid email or password');
    }
    if (acct.failedAttempts > 0 || acct.lockedUntil) {
      await this.db.authAccount.update({ where: { id: acct.id }, data: { failedAttempts: 0, lockedUntil: null } });
    }
    return { accountId: acct.id, lastCompany: acct.lastCompany };
  }

  async changePassword(accountId: string, current: string, next: string): Promise<void> {
    const acct = await this.db.authAccount.findUnique({ where: { id: accountId } });
    if (!acct || !(await argon2.verify(acct.passwordHash, current).catch(() => false))) {
      throw new HttpError(400, 'WRONG_PASSWORD', 'Current password is incorrect');
    }
    await this.db.authAccount.update({ where: { id: accountId }, data: { passwordHash: await hashPassword(next) } });
  }

  async upsertAccount(email: string, password: string): Promise<void> {
    const passwordHash = await hashPassword(password);
    await this.db.authAccount.upsert({
      where: { email },
      update: { passwordHash, failedAttempts: 0, lockedUntil: null },
      create: { email, passwordHash },
    });
  }
}
