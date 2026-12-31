// # Dual-Company Prisma Registry: isolates ubi_system, ubi_angalamman, and ubi_bhagavathi clients
import { PrismaClient as CompanyClient } from './generated/company';
import { PrismaClient as SystemClient } from './generated/system';
import type { CompanyCode } from '@ubi/shared';
import { COMPANY_CODES } from '@ubi/shared';
import { companyUrls, systemUrls } from './config';
import type { Env } from './config';

export type CompanyDb = CompanyClient;
export type SystemDb = SystemClient;

/**
 * The ONLY place where company database URLs are turned into clients.
 * Handlers never receive a URL or a code-to-client map: they get a single `req.db`
 * resolved from the session's selected company, so cross-company access is impossible by construction.
 */
export class DbRegistry {
  private readonly clients = new Map<CompanyCode, CompanyDb>();
  private sys: SystemDb | undefined;

  constructor(private readonly environment: Env) {}

  company(code: CompanyCode): CompanyDb {
    if (!COMPANY_CODES.includes(code)) throw new Error(`Unknown company: ${String(code)}`);
    let c = this.clients.get(code);
    if (!c) {
      c = new CompanyClient({ datasourceUrl: companyUrls(code, this.environment).url });
      this.clients.set(code, c);
    }
    return c;
  }

  system(): SystemDb {
    this.sys ??= new SystemClient({ datasourceUrl: systemUrls(this.environment).url });
    return this.sys;
  }

  async disconnectAll(): Promise<void> {
    await Promise.all([...this.clients.values()].map((c) => c.$disconnect()));
    await this.sys?.$disconnect();
    this.clients.clear();
    this.sys = undefined;
  }
}
