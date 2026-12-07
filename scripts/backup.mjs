import { DatabaseSync, backup } from 'node:sqlite';
import { mkdirSync, chmodSync } from 'node:fs';
import { resolve } from 'node:path';
process.umask(0o077);
const source = resolve(process.env.DB_PATH || 'data/autoflow.sqlite');
const directory = resolve(process.env.BACKUP_DIR || 'backups');
mkdirSync(directory, { recursive: true, mode: 0o700 });
const target = resolve(directory, `autoflow-${new Date().toISOString().replaceAll(':', '-')}.sqlite`);
const db = new DatabaseSync(source, { readOnly: true });
try { await backup(db, target); chmodSync(target, 0o600); console.log(target); }
finally { db.close(); }
