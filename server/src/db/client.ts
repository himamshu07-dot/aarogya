import { PGlite } from '@electric-sql/pglite';
import { SCHEMA_SQL } from './schema.js';
import { config } from '../config.js';

export type Database = PGlite;

export async function createDatabase(dataDir: string = config.dataDir): Promise<Database> {
  const db = dataDir === 'memory://' ? new PGlite() : new PGlite(dataDir);
  await db.waitReady;
  await db.exec(SCHEMA_SQL);
  return db;
}
