import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';

export interface EmbeddedOpts {
  dataDir: string;
  port: number;
  databases: string[];
}

/** Local PostgreSQL for development and tests only (production uses Neon). */
export async function startEmbedded(opts: EmbeddedOpts): Promise<{ stop: () => Promise<void>; urlFor: (db: string) => string }> {
  const fresh = !existsSync(opts.dataDir);
  const pg = new EmbeddedPostgres({
    databaseDir: opts.dataDir,
    user: 'postgres',
    password: 'postgres',
    port: opts.port,
    persistent: true,
    onLog: () => undefined,
    onError: () => undefined,
  });
  if (fresh) await pg.initialise();
  await pg.start();
  for (const d of opts.databases) {
    try {
      await pg.createDatabase(d);
    } catch {
      /* already exists */
    }
  }
  return {
    stop: () => pg.stop(),
    urlFor: (db) => `postgresql://postgres:postgres@127.0.0.1:${opts.port}/${db}`,
  };
}
