import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { Store } from '../server/store.mjs';
import { deliverBatch, signPayload } from '../server/worker.mjs';
import { config, lead, key } from './helpers.mjs';
const enabled = () => config({ webhookEnabled: true, webhookUrl: 'https://receiver.example.test/events', webhookSecret: 'test-signing-secret-not-for-production' });
test('disabled webhooks never invoke fetch or claim an event', async () => {
  const store = new Store(':memory:');
  try {
    const { id } = store.createLead(lead(), key());
    const result = await deliverBatch(store, config(), { fetchImpl: () => assert.fail('must not send') });
    assert.equal(result, 0); assert.equal(store.getLead(id).deliveryAttempts, 0);
  } finally { store.close(); }
});
test('delivery signs exact bytes and includes a stable event id', async () => {
  const store = new Store(':memory:');
  try {
    const { id } = store.createLead(lead(), key()); let sent;
    const cfg = enabled();
    assert.equal(await deliverBatch(store, cfg, { fetchImpl: async (url, options) => { sent = options; assert.equal(url, cfg.webhookUrl); return new Response('ok'); } }), 1);
    const expected = 'sha256=' + createHmac('sha256', cfg.webhookSecret).update(`${sent.headers['x-autoflow-timestamp']}.${sent.body}`).digest('hex');
    assert.equal(sent.headers['x-autoflow-signature'], expected);
    assert.equal(JSON.parse(sent.body).id, sent.headers['x-autoflow-event-id']);
    assert.equal(JSON.parse(sent.body).lead.id, id); assert.equal(sent.redirect, 'error');
    assert.equal(store.getLead(id).deliveryState, 'delivered');
  } finally { store.close(); }
});
test('failed deliveries back off, exhaust after six attempts and can be requeued', async () => {
  const store = new Store(':memory:');
  try {
    let now = Date.now(); const { id } = store.createLead(lead(), key(), now);
    for (let i = 0; i < 6; i++) {
      await deliverBatch(store, enabled(), { now: () => now, fetchImpl: async () => new Response('not stored or logged', { status: 503 }) });
      now += 3600001;
    }
    assert.equal(store.getLead(id).deliveryState, 'dead'); assert.equal(store.getLead(id).deliveryAttempts, 6);
    assert.equal(store.getLead(id).deliveryError, 'http_503');
    assert.equal(store.retryDelivery(id, now), true);
    await deliverBatch(store, enabled(), { now: () => now, fetchImpl: async () => new Response('ok') });
    assert.equal(store.getLead(id).deliveryState, 'delivered');
  } finally { store.close(); }
});
test('network failures retain the enquiry without leaking the error text', async () => {
  const store = new Store(':memory:');
  try {
    const { id } = store.createLead(lead(), key());
    await deliverBatch(store, enabled(), { fetchImpl: async () => { throw new Error('secret URL or customer record'); } });
    assert.equal(store.getLead(id).deliveryState, 'pending');
    assert.equal(store.getLead(id).deliveryError, 'network_or_timeout');
  } finally { store.close(); }
});
test('signature changes when body or timestamp is altered', () => {
  assert.notEqual(signPayload('secret', '1', '{}'), signPayload('secret', '2', '{}'));
  assert.notEqual(signPayload('secret', '1', '{}'), signPayload('secret', '1', '{"a":1}'));
});
