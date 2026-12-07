import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../server/app.mjs';
import { Store } from '../server/store.mjs';
import { config, lead, key, TEST_TOKEN } from './helpers.mjs';
let store, server, base, cfg;
beforeEach(async () => {
  cfg = config(); store = new Store(':memory:');
  server = createApp(cfg, store, { logger: { error() {} } });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
});
afterEach(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); store.close(); });
async function call(path, { method = 'GET', body, headers = {}, cookie } = {}) {
  const response = await fetch(base + path, { method, headers: {
    origin: cfg.publicUrl, ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    ...(cookie ? { cookie } : {}), ...headers
  }, ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}) });
  return { status: response.status, headers: response.headers, data: await response.json() };
}
const submit = (input = lead(), requestKey = key()) => call('/api/leads', { method: 'POST', body: input, headers: { 'idempotency-key': requestKey } });
async function login() {
  const response = await call('/api/admin/session', { method: 'POST', body: { token: TEST_TOKEN } });
  assert.equal(response.status, 200); return response.headers.get('set-cookie').split(';')[0];
}
test('public configuration excludes secrets and health checks storage', async () => {
  const result = await call('/api/config'); assert.equal(result.status, 200);
  assert.equal(result.data.adminToken, undefined); assert.equal(result.data.webhookSecret, undefined);
  assert.equal((await call('/healthz')).data.ok, true);
});
test('valid enquiry receives a stored reference and retries do not duplicate', async () => {
  const requestKey = key(), first = await submit(lead(), requestKey), second = await submit(lead(), requestKey);
  assert.equal(first.status, 201); assert.equal(second.status, 200);
  assert.equal(first.data.reference, second.data.reference); assert.equal(store.listLeads().total, 1);
});
test('conflicting idempotency reuse returns 409', async () => {
  const requestKey = key(); await submit(lead(), requestKey);
  assert.equal((await submit(lead({ company: 'Other Example Company' }), requestKey)).status, 409);
});
test('invalid fields and absent consent are rejected before storage', async () => {
  const response = await submit(lead({ email: 'bad', consent: false }));
  assert.equal(response.status, 422); assert.ok(response.data.fields.email); assert.ok(response.data.fields.consent);
  assert.equal(store.listLeads().total, 0);
});
test('missing idempotency key is rejected', async () => assert.equal((await call('/api/leads', { method: 'POST', body: lead() })).status, 400));
test('honeypot submissions are not persisted', async () => {
  assert.equal((await submit(lead({ website: 'spam' }))).status, 202); assert.equal(store.listLeads().total, 0);
});
test('cross-origin writes are rejected', async () => {
  const result = await call('/api/leads', { method: 'POST', body: lead(), headers: { origin: 'https://evil.example', 'idempotency-key': key() } });
  assert.equal(result.status, 403); assert.equal(store.listLeads().total, 0);
});
test('rejects invalid JSON, wrong content type and oversized bodies', async () => {
  assert.equal((await call('/api/leads', { method: 'POST', body: '{broken' })).status, 400);
  assert.equal((await call('/api/leads', { method: 'POST', body: lead(), headers: { 'content-type': 'text/plain' } })).status, 415);
  assert.equal((await call('/api/leads', { method: 'POST', body: { message: 'x'.repeat(18000) } })).status, 413);
});
test('public rate limits cannot be bypassed with untrusted forwarded headers', async () => {
  for (let i = 0; i < 10; i++) await call('/api/leads', { method: 'POST', body: lead(), headers: { 'idempotency-key': key(), 'x-forwarded-for': `198.51.100.${i}` } });
  const result = await submit(); assert.equal(result.status, 429); assert.ok(Number(result.headers.get('retry-after')) > 0);
});
test('operator data requires a session and login is throttled', async () => {
  assert.equal((await call('/api/admin/leads')).status, 401);
  for (let i = 0; i < 5; i++) assert.equal((await call('/api/admin/session', { method: 'POST', body: { token: 'wrong' } })).status, 401);
  assert.equal((await call('/api/admin/session', { method: 'POST', body: { token: TEST_TOKEN } })).status, 429);
});
test('operator session uses an HTTP-only strict cookie and logout revokes it', async () => {
  const result = await call('/api/admin/session', { method: 'POST', body: { token: TEST_TOKEN } });
  assert.match(result.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
  const cookie = result.headers.get('set-cookie').split(';')[0];
  assert.equal((await call('/api/admin/session', { cookie })).status, 200);
  assert.equal((await call('/api/admin/session', { method: 'DELETE', cookie })).status, 200);
  assert.equal((await call('/api/admin/leads', { cookie })).status, 401);
});
test('operator can list, qualify and delete a saved enquiry', async () => {
  const saved = await submit(), id = saved.data.reference, cookie = await login();
  const listing = await call('/api/admin/leads', { cookie });
  assert.equal(listing.data.total, 1); assert.equal(listing.data.items[0].idempotency_key, undefined);
  assert.equal((await call(`/api/admin/leads/${id}`, { method: 'PATCH', cookie, body: { status: 'qualified' } })).data.status, 'qualified');
  assert.equal((await call('/api/admin/leads?status=qualified', { cookie })).data.total, 1);
  assert.equal((await call(`/api/admin/leads/${id}`, { method: 'DELETE', cookie })).status, 200);
  assert.equal(store.listLeads().total, 0);
});
test('operator mutations reject CSRF and invalid statuses', async () => {
  const saved = await submit(), cookie = await login(), path = `/api/admin/leads/${saved.data.reference}`;
  assert.equal((await call(path, { method: 'DELETE', cookie, headers: { origin: 'https://evil.example' } })).status, 403);
  assert.equal((await call(path, { method: 'PATCH', cookie, body: { status: 'administrator' } })).status, 422);
  assert.equal(store.listLeads().total, 1);
});
test('pagination and filters validate bounds', async () => {
  const cookie = await login();
  for (const query of ['page=-1', 'page=1.5', 'limit=1000', 'status=bad']) assert.equal((await call('/api/admin/leads?' + query, { cookie })).status, 400);
});
test('security headers are present and private APIs are not cached', async () => {
  const result = await call('/api/config');
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.equal(result.headers.get('x-frame-options'), 'DENY');
  assert.match(result.headers.get('content-security-policy'), /frame-ancestors 'none'/);
});
test('unknown paths and attempts to read source are not served', async () => {
  assert.equal((await call('/server/config.mjs')).status, 404);
  assert.equal((await call('/.env')).status, 404);
  assert.equal((await call('/api/unknown')).status, 404);
});
