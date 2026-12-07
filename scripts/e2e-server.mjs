import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const directory = mkdtempSync(join(tmpdir(), 'autoflow-e2e-'));
const child = spawn(process.execPath, ['server/index.mjs'], { stdio: 'inherit', env: {
  ...process.env, NODE_ENV: 'test', HOST: '127.0.0.1', PORT: '4173', PUBLIC_URL: 'http://127.0.0.1:4173',
  ADMIN_TOKEN: 'autoflow-test-only-operator-token-not-for-production',
  BUSINESS_NAME: 'Example Test Operator', PUBLIC_CONTACT_EMAIL: 'owner@example.test',
  DB_PATH: join(directory, 'test.sqlite'), ENABLE_WEBHOOK_DELIVERY: 'false', WEBHOOK_URL: '', WEBHOOK_SECRET: ''
} });
child.on('exit', code => { rmSync(directory, { recursive: true, force: true }); process.exitCode = code || 0; });
process.on('SIGINT', () => child.kill('SIGINT'));
process.on('SIGTERM', () => child.kill('SIGTERM'));
