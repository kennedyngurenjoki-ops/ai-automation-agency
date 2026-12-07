import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, chmodSync } from 'node:fs';
import { dirname } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { PRIVACY_VERSION } from '../shared/validation.mjs';

const iso = value => new Date(value).toISOString();
export const digest = value => createHash('sha256').update(value).digest('hex');
export class Store {
  constructor(filename) {
    if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(filename);
    if (filename !== ':memory:') chmodSync(filename, 0o600);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS leads (
        id TEXT PRIMARY KEY, company TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL,
        service TEXT NOT NULL, budget TEXT NOT NULL, message TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','contacted','qualified','won','lost')),
        consent_at TEXT NOT NULL, privacy_version TEXT NOT NULL,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
        idempotency_key TEXT NOT NULL UNIQUE, body_hash TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS outbox (
        id TEXT PRIMARY KEY, lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
        type TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0,
        next_attempt_at TEXT NOT NULL, lease_until TEXT, lease_token TEXT, last_error TEXT,
        created_at TEXT NOT NULL, delivered_at TEXT, UNIQUE(lead_id,type)
      );
      CREATE INDEX IF NOT EXISTS outbox_due ON outbox(state,next_attempt_at);
      CREATE INDEX IF NOT EXISTS leads_created ON leads(created_at DESC,id DESC);
      CREATE TABLE IF NOT EXISTS followups (
        lead_id TEXT PRIMARY KEY REFERENCES leads(id) ON DELETE CASCADE,
        due_at TEXT NOT NULL, completed_at TEXT
      );
      CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, expires_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS audit_events (id TEXT PRIMARY KEY, event TEXT NOT NULL, created_at TEXT NOT NULL);
      PRAGMA user_version = 1;
    `);
  }
  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); this.db.exec('COMMIT'); return result; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  audit(event, now = Date.now()) {
    this.db.prepare('INSERT INTO audit_events VALUES (?,?,?)').run(randomUUID(), event, iso(now));
  }
  createLead(value, key, now = Date.now()) {
    const { website, ...safe } = value;
    const hash = digest(JSON.stringify(safe));
    return this.transaction(() => {
      const existing = this.db.prepare('SELECT id,body_hash FROM leads WHERE idempotency_key=?').get(key);
      if (existing) return { id: existing.id, duplicate: true, conflict: existing.body_hash !== hash };
      const id = randomUUID();
      const at = iso(now);
      this.db.prepare(`INSERT INTO leads (id,company,name,email,service,budget,message,consent_at,privacy_version,created_at,updated_at,idempotency_key,body_hash) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, safe.company, safe.name, safe.email, safe.service, safe.budget, safe.message, at, PRIVACY_VERSION, at, at, key, hash);
      this.db.prepare('INSERT INTO outbox (id,lead_id,type,next_attempt_at,created_at) VALUES (?,?,?,?,?)').run(randomUUID(), id, 'lead.created', at, at);
      this.db.prepare('INSERT INTO followups (lead_id,due_at) VALUES (?,?)').run(id, iso(now + 86400000));
      this.audit('lead.created', now);
      return { id, duplicate: false, conflict: false };
    });
  }
  getLead(id) {
    const row = this.db.prepare(`SELECT l.*,f.due_at,f.completed_at,o.state AS delivery_state,o.attempts AS delivery_attempts,o.last_error AS delivery_error FROM leads l JOIN followups f ON f.lead_id=l.id JOIN outbox o ON o.lead_id=l.id WHERE l.id=?`).get(id);
    if (!row) return null;
    return {
      id: row.id, company: row.company, name: row.name, email: row.email,
      service: row.service, budget: row.budget, message: row.message, status: row.status,
      consentAt: row.consent_at, privacyVersion: row.privacy_version,
      createdAt: row.created_at, updatedAt: row.updated_at,
      followupDueAt: row.due_at, followupCompletedAt: row.completed_at,
      deliveryState: row.delivery_state, deliveryAttempts: row.delivery_attempts, deliveryError: row.delivery_error
    };
  }
  listLeads({ status = '', page = 1, limit = 20 } = {}) {
    const where = status ? 'WHERE status=?' : '';
    const args = status ? [status] : [];
    const total = this.db.prepare(`SELECT count(*) AS n FROM leads ${where}`).get(...args).n;
    const rows = this.db.prepare(`SELECT id FROM leads ${where} ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?`).all(...args, limit, (page - 1) * limit);
    return { items: rows.map(row => this.getLead(row.id)), total, page, limit };
  }
  summary(now = Date.now()) {
    const counts = Object.fromEntries(this.db.prepare('SELECT status,count(*) AS n FROM leads GROUP BY status').all().map(r => [r.status, r.n]));
    const overdue = this.db.prepare('SELECT count(*) AS n FROM followups WHERE completed_at IS NULL AND due_at<?').get(iso(now)).n;
    const deliveries = Object.fromEntries(this.db.prepare('SELECT state,count(*) AS n FROM outbox GROUP BY state').all().map(r => [r.state, r.n]));
    return { counts, overdue, deliveries };
  }
  setStatus(id, status, now = Date.now()) {
    return this.transaction(() => {
      const result = this.db.prepare('UPDATE leads SET status=?,updated_at=? WHERE id=?').run(status, iso(now), id);
      if (!result.changes) return null;
      this.db.prepare('UPDATE followups SET completed_at=? WHERE lead_id=?').run(status === 'new' ? null : iso(now), id);
      this.audit('lead.status_changed', now);
      return this.getLead(id);
    });
  }
  deleteLead(id, now = Date.now()) {
    return this.transaction(() => {
      const result = this.db.prepare('DELETE FROM leads WHERE id=?').run(id);
      if (result.changes) this.audit('lead.deleted', now);
      return Boolean(result.changes);
    });
  }
  rateLimit(key, max, windowSeconds, now = Date.now()) {
    const row = this.db.prepare(`INSERT INTO rate_limits (key,count,expires_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN expires_at<=? THEN 1 ELSE count+1 END, expires_at=CASE WHEN expires_at<=? THEN excluded.expires_at ELSE expires_at END RETURNING count,expires_at`).get(key, iso(now + windowSeconds * 1000), iso(now), iso(now));
    return { allowed: row.count <= max, retryAfter: Math.max(1, Math.ceil((Date.parse(row.expires_at) - now) / 1000)) };
  }
  createSession(hash, seconds, now = Date.now()) {
    this.db.prepare('INSERT INTO sessions VALUES (?,?)').run(hash, iso(now + seconds * 1000));
    this.audit('admin.login', now);
  }
  hasSession(hash, now = Date.now()) {
    return Boolean(this.db.prepare('SELECT 1 FROM sessions WHERE hash=? AND expires_at>?').get(hash, iso(now)));
  }
  deleteSession(hash) { this.db.prepare('DELETE FROM sessions WHERE hash=?').run(hash); }
  claimDelivery(now = Date.now()) {
    return this.transaction(() => {
      const row = this.db.prepare(`SELECT * FROM outbox WHERE (state='pending' AND next_attempt_at<=?) OR (state='processing' AND lease_until<=?) ORDER BY created_at LIMIT 1`).get(iso(now), iso(now));
      if (!row) return null;
      const leaseToken = randomUUID();
      this.db.prepare(`UPDATE outbox SET state='processing',attempts=attempts+1,lease_until=?,lease_token=? WHERE id=?`).run(iso(now + 60000), leaseToken, row.id);
      return { id: row.id, type: row.type, createdAt: row.created_at, attempts: row.attempts + 1, leaseToken, lead: this.getLead(row.lead_id) };
    });
  }
  finishDelivery(event, error = null, now = Date.now()) {
    if (!error) {
      this.db.prepare(`UPDATE outbox SET state='delivered',delivered_at=?,lease_until=NULL,lease_token=NULL,last_error=NULL WHERE id=? AND lease_token=?`).run(iso(now), event.id, event.leaseToken);
    } else {
      const dead = event.attempts >= 6;
      const delay = Math.min(3600000, 30000 * (2 ** Math.min(event.attempts - 1, 7)));
      this.db.prepare(`UPDATE outbox SET state=?,next_attempt_at=?,last_error=?,lease_until=NULL,lease_token=NULL WHERE id=? AND lease_token=?`).run(dead ? 'dead' : 'pending', iso(now + delay), error.slice(0, 120), event.id, event.leaseToken);
    }
  }
  retryDelivery(leadId, now = Date.now()) {
    const result = this.db.prepare(`UPDATE outbox SET state='pending',attempts=0,next_attempt_at=?,last_error=NULL WHERE lead_id=? AND state='dead'`).run(iso(now), leadId);
    if (result.changes) this.audit('delivery.retry_requested', now);
    return Boolean(result.changes);
  }
  cleanup(retentionDays, now = Date.now()) {
    return this.transaction(() => {
      const deleted = this.db.prepare('DELETE FROM leads WHERE created_at<?').run(iso(now - retentionDays * 86400000)).changes;
      this.db.prepare('DELETE FROM sessions WHERE expires_at<=?').run(iso(now));
      this.db.prepare('DELETE FROM rate_limits WHERE expires_at<=?').run(iso(now));
      this.db.prepare('DELETE FROM audit_events WHERE created_at<?').run(iso(now - retentionDays * 86400000));
      if (deleted) this.audit('retention.purged', now);
      return deleted;
    });
  }
  close() { this.db.close(); }
}
