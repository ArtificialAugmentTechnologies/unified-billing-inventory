import { resolve } from 'node:path';
import { startEmbedded } from './pg';

const dataDir = resolve(process.cwd(), '../../.pgdata');
const db = await startEmbedded({
  dataDir,
  port: 54329,
  databases: ['ubi_system', 'ubi_angalamman', 'ubi_bhagavathi'],
});
console.log('Dev PostgreSQL running on 127.0.0.1:54329. Databases: ubi_system, ubi_angalamman, ubi_bhagavathi');
console.log('Ctrl+C to stop.');
process.on('SIGINT', () => {
  void db.stop().then(() => process.exit(0));
});
setInterval(() => undefined, 1 << 30);
