import { randomUUID } from 'node:crypto';
import { loadConfig } from '../server/config.mjs';
export const TEST_TOKEN = 'autoflow-test-only-operator-token-not-for-production';
export function config(extra = {}) { return { ...loadConfig({ NODE_ENV: 'test', ADMIN_TOKEN: TEST_TOKEN, DB_PATH: ':memory:', PUBLIC_URL: 'http://localhost:3000' }), ...extra }; }
export function lead(extra = {}) { return { company: 'Example Studio', name: 'Example Owner', email: 'owner@example.test', service: 'starter', budget: '$750–$1,500', message: 'Move website enquiries into a CRM and create a follow-up task.', consent: true, website: '', ...extra }; }
export const key = () => randomUUID();
