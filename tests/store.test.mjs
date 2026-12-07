import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store, digest } from '../server/store.mjs';
import { lead, key } from './helpers.mjs';

test('lead, notification and follow-up are written atomically', () => {
  const store = new Store(':memory:');
  try {
    const result = store.createLead(lead(), key());
    assert.equal(store.getLead(result.id).status, 'new');
    assert.equal(store.db.prepare('SELECT count(*) AS n FROM outbox').get().n, 1);
    assert.equal(store.db.prepare('SELECT count(*) AS n FROM followups').get().n, 1);
    assert.equal(Date.parse(store.getLead(result.id).followupDueAt) - Date.parse(store.getLead(result.id).createdAt), 86400000);
  } finally { store.close(); }
});
test('transaction rolls back every write if follow-up creation fails', () => {
  const store = new Store(':memory:');
  try {
    store.db.exec("CREATE TRIGGER fail_followup BEFORE INSERT ON followups BEGIN SELECT RAISE(ABORT,'test failure'); END;");
    assert.throws(() => store.createLead(lead(), key()), /test failure/);
    assert.equal(store.db.prepare('SELECT count(*) AS n FROM leads').get().n, 0);
    assert.equal(store.db.prepare('SELECT count(*) AS n FROM outbox').get().n, 0);
  } finally { store.close(); }
});
test('submission retries deduplicate and conflicting reuse is identified', () => {
  const store = new Store(':memory:');
  try {
    const requestKey = key(), first = store.createLead(lead(), requestKey);
    const second = store.createLead(lead(), requestKey);
    assert.equal(second.id, first.id); assert.equal(second.duplicate, true);
    assert.equal(store.createLead(lead({ company: 'Different Company' }), requestKey).conflict, true);
    assert.equal(store.listLeads().total, 1);
  } finally { store.close(); }
});
test('records survive reopening and database file is owner-only', () => {
  const directory = mkdtempSync(join(tmpdir(), 'autoflow-store-')), filename = join(directory, 'store.sqlite');
  let store = new Store(filename);
  try {
    const { id } = store.createLead(lead(), key()); store.close(); store = new Store(filename);
    assert.equal(store.getLead(id).email, 'owner@example.test');
    assert.equal(statSync(filename).mode & 0o777, 0o600);
  } finally { store.close(); rmSync(directory, { recursive: true, force: true }); }
});
test('lead deletion cascades to outbox and follow-ups', () => {
  const store = new Store(':memory:');
  try {
    const { id } = store.createLead(lead(), key()); assert.equal(store.deleteLead(id), true);
    assert.equal(store.getLead(id), null);
    assert.equal(store.db.prepare('SELECT count(*) AS n FROM outbox').get().n, 0);
    assert.equal(store.db.prepare('SELECT count(*) AS n FROM followups').get().n, 0);
  } finally { store.close(); }
});
test('retention removes old enquiries and their pending notifications', () => {
  const store = new Store(':memory:');
  try {
    const now = Date.now();
    store.createLead(lead(), key(), now - 91 * 86400000);
    store.createLead(lead(), key(), now);
    assert.equal(store.cleanup(90, now), 1); assert.equal(store.listLeads().total, 1);
  } finally { store.close(); }
});
test('status changes complete the internal follow-up task', () => {
  const store = new Store(':memory:');
  try {
    const { id } = store.createLead(lead(), key());
    assert.ok(store.setStatus(id, 'contacted').followupCompletedAt);
    assert.equal(store.setStatus(id, 'new').followupCompletedAt, null);
  } finally { store.close(); }
});
test('sessions expire and rate limits recover after their window', () => {
  const store = new Store(':memory:');
  try {
    const now = Date.now(); store.createSession(digest('test-session'), 10, now);
    assert.equal(store.hasSession(digest('test-session'), now + 9000), true);
    assert.equal(store.hasSession(digest('test-session'), now + 11000), false);
    assert.equal(store.rateLimit('test-key', 1, 10, now).allowed, true);
    assert.equal(store.rateLimit('test-key', 1, 10, now + 1).allowed, false);
    assert.equal(store.rateLimit('test-key', 1, 10, now + 11000).allowed, true);
  } finally { store.close(); }
});
test('expired leases can be reclaimed without a stale worker overwriting the result', () => {
  const store = new Store(':memory:');
  try {
    const now = Date.now(); store.createLead(lead(), key(), now);
    const first = store.claimDelivery(now); assert.equal(store.claimDelivery(now + 1), null);
    const second = store.claimDelivery(now + 61000); assert.equal(second.id, first.id);
    store.finishDelivery(first, null, now + 62000);
    assert.equal(store.getLead(first.lead.id).deliveryState, 'processing');
    store.finishDelivery(second, null, now + 62000);
    assert.equal(store.getLead(first.lead.id).deliveryState, 'delivered');
  } finally { store.close(); }
});
