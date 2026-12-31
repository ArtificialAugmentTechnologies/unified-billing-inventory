import type { CompanyCode } from '@ubi/shared';
import type { CompanyDb } from './db';

export interface SessionInfo {
  id: string;
  accountId: string;
  email: string;
  selectedCompany: CompanyCode | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      session?: SessionInfo;
      /** Company database resolved from the session. Only set by requireCompany. */
      db?: CompanyDb;
      company?: CompanyCode;
      staffName?: string;
      validatedQuery?: unknown;
    }
  }
}
