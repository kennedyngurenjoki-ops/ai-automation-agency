import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../server/config.mjs';
import { TEST_TOKEN } from './helpers.mjs';
const base = { ADMIN_TOKEN: TEST_TOKEN };
test('requires an operator secret in every environment', () => assert.throws(() => loadConfig({}), /ADMIN_TOKEN/));
test('production refuses missing operator identity', () => assert.throws(() => loadConfig({ ...base, NODE_ENV: 'production', PUBLIC_URL: 'https://example.test' }), /BUSINESS_NAME/));
test('production refuses insecure public origin', () => assert.throws(() => loadConfig({ ...base, NODE_ENV: 'production' }), /HTTPS/));
test('does not allow a path or credentials in PUBLIC_URL', () => {
  assert.throws(() => loadConfig({ ...base, PUBLIC_URL: 'https://example.test/path' }), /origin/);
  assert.throws(() => loadConfig({ ...base, PUBLIC_URL: 'https://user:pass@example.test' }), /origin/);
});
test('outbound delivery is disabled by default', () => assert.equal(loadConfig(base).webhookEnabled, false));
test('outbound delivery requires destination and signing secret', () => assert.throws(() => loadConfig({ ...base, ENABLE_WEBHOOK_DELIVERY: 'true' }), /Webhook delivery/));
test('production refuses HTTP webhooks', () => assert.throws(() => loadConfig({ ...base, WEBHOOK_URL: 'http://example.test' }), /HTTPS/));
test('validates retention and exact trusted proxy addresses', () => {
  assert.throws(() => loadConfig({ ...base, LEAD_RETENTION_DAYS: '0' }), /LEAD_RETENTION_DAYS/);
  assert.throws(() => loadConfig({ ...base, TRUSTED_PROXY_IPS: '*' }), /TRUSTED_PROXY_IPS/);
});
test('valid production configuration is accepted without enabling delivery', () => {
  const value = loadConfig({ ...base, NODE_ENV: 'production', PUBLIC_URL: 'https://example.test', BUSINESS_NAME: 'Example Test Operator', PUBLIC_CONTACT_EMAIL: 'owner@example.test' });
  assert.equal(value.production, true); assert.equal(value.webhookEnabled, false);
});
