import React, { useEffect, useState } from 'react';
import { SERVICES, STATUSES } from '../../shared/validation.mjs';

export default function Admin() {
  const [phase, setPhase] = useState('checking');
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [leads, setLeads] = useState({ items: [], total: 0, page: 1, limit: 10 });
  const [summary, setSummary] = useState(null);
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  async function api(path, options = {}) {
    const response = await fetch(path, { credentials: 'same-origin', ...options, headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers } });
    const value = await response.json();
    if (!response.ok) {
      if (response.status === 401) { setPhase('out'); setLeads({ items: [], total: 0, page: 1, limit: 10 }); setSummary(null); }
      throw new Error(value.error || 'The request could not be completed.');
    }
    return value;
  }
  useEffect(() => {
    let active = true;
    api('/api/admin/session').then(() => { if (active) setPhase('in'); }).catch(error => { if (active) { setPhase('out'); if (!error.message.includes('Sign in')) setError(error.message); } });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (phase !== 'in') return;
    let active = true;
    setBusy(true); setError('');
    Promise.all([api(`/api/admin/leads?status=${encodeURIComponent(status)}&page=${page}&limit=10`), api('/api/admin/summary')]).then(([list, overview]) => { if (active) { setLeads(list); setSummary(overview); } }).catch(error => { if (active) setError(error.message); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [phase, status, page, revision]);
  async function login(event) {
    event.preventDefault(); setBusy(true); setError('');
    try { await api('/api/admin/session', { method: 'POST', body: JSON.stringify({ token }) }); setToken(''); setPhase('in'); }
    catch (error) { setError(error.message); }
    finally { setBusy(false); }
  }
  async function action(path, options) {
    setBusy(true); setError('');
    try { await api(path, options); setRevision(value => value + 1); }
    catch (error) { setError(error.message); }
    finally { setBusy(false); }
  }
  async function logout() {
    setBusy(true); setError('');
    try { await api('/api/admin/session', { method: 'DELETE' }); setPhase('out'); setLeads({ items: [], total: 0, page: 1, limit: 10 }); setSummary(null); }
    catch (error) { setError(error.message); }
    finally { setBusy(false); }
  }
  if (phase === 'checking') return <section className="section narrow" role="status">Checking operator session…</section>;
  if (phase === 'out') return <section className="section narrow"><p className="eyebrow">Private workspace</p><h1 className="page-title">Operator sign-in</h1><p>Use the deployment's operator token. It is exchanged for an expiring, HttpOnly session cookie and is not saved in browser storage.</p>{error && <div className="notice error" role="alert">{error}</div>}<form className="form-card" onSubmit={login}><div className="field"><label htmlFor="operator-token">Operator token</label><input id="operator-token" type="password" value={token} onChange={event => setToken(event.target.value)} autoComplete="off" minLength={32} maxLength={256} required /></div><button disabled={busy || !token}>{busy ? 'Signing in…' : 'Sign in'}</button></form></section>;
  return <section className="section container"><div className="dashboard-heading"><div><p className="eyebrow">Private operator workspace</p><h1 className="page-title">Make the next handoff.</h1></div><button className="secondary" disabled={busy} onClick={logout}>Sign out</button></div>{error && <div className="notice error" role="alert">{error}</div>}
    {summary && <><div className="metrics"><div><strong>{Object.values(summary.counts).reduce((sum, count) => sum + count, 0)}</strong><span>Stored inquiries</span></div><div><strong>{summary.counts.new || 0}</strong><span>New</span></div><div><strong>{summary.overdue}</strong><span>Follow-up overdue</span></div><div><strong>{summary.deliveries.dead || 0}</strong><span>Exhausted deliveries</span></div></div><p className="notice">{summary.webhookEnabled ? 'Webhook delivery is enabled. Check delivery states and failed events below.' : 'External webhook delivery is OFF. Inquiries remain saved here; no CRM or email notification has been sent.'}</p></>}
    <div className="dashboard-controls"><div className="field"><label htmlFor="status-filter">Filter by status</label><select id="status-filter" value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}><option value="">All statuses</option>{STATUSES.map(value => <option key={value}>{value}</option>)}</select></div><button className="secondary" disabled={busy} onClick={() => setRevision(value => value + 1)}>Refresh inquiries</button></div>
    <div aria-live="polite">{busy && <p>Updating workspace…</p>}</div>{!leads.items.length && !busy && <div className="empty-state"><h2>No inquiries on this page.</h2><p>New submissions will appear here after they have been saved.</p></div>}
    <div className="lead-list">{leads.items.map(lead => <article className="lead-card" key={lead.id}><div className="lead-heading"><div><h2>{lead.company}</h2><p>{lead.name} · <a href={`mailto:${encodeURIComponent(lead.email)}`}>{lead.email}</a></p></div><span className="pill">{SERVICES[lead.service] || lead.service}</span></div><div className="lead-meta"><span>Received {new Date(lead.createdAt).toLocaleString()}</span><span>Budget: {lead.budget}</span><span>Delivery: {lead.deliveryState} ({lead.deliveryAttempts} attempts)</span></div><p className="preserve-lines">{lead.message}</p><details><summary>Reference, consent & follow-up</summary><dl className="review-list"><div><dt>Reference</dt><dd><code>{lead.id}</code></dd></div><div><dt>Consent recorded</dt><dd>{new Date(lead.consentAt).toLocaleString()} · {lead.privacyVersion}</dd></div><div><dt>Follow-up due</dt><dd>{new Date(lead.followupDueAt).toLocaleString()} {lead.followupCompletedAt ? '· completed' : '· open'}</dd></div>{lead.deliveryError && <div><dt>Delivery error</dt><dd>{lead.deliveryError}</dd></div>}</dl></details><div className="lead-actions"><label>Status <select aria-label={`Status for ${lead.company}`} value={lead.status} disabled={busy} onChange={event => action(`/api/admin/leads/${lead.id}`, { method: 'PATCH', body: JSON.stringify({ status: event.target.value }) })}>{STATUSES.map(value => <option key={value}>{value}</option>)}</select></label>{lead.deliveryState === 'dead' && <button className="secondary small" disabled={busy} onClick={() => action(`/api/admin/leads/${lead.id}/retry-delivery`, { method: 'POST' })}>Retry delivery</button>}<button className="danger small" disabled={busy} onClick={() => { if (window.confirm(`Permanently delete the stored inquiry from ${lead.company} and its pending delivery? This cannot be undone in this workspace.`)) action(`/api/admin/leads/${lead.id}`, { method: 'DELETE' }); }}>Delete inquiry</button></div></article>)}</div>
    <div className="pagination"><button className="secondary small" disabled={busy || page <= 1} onClick={() => setPage(value => value - 1)}>Previous</button><span>Page {page} · {leads.total} matching inquiries</span><button className="secondary small" disabled={busy || page * 10 >= leads.total} onClick={() => setPage(value => value + 1)}>Next</button></div><p className="fine-print">Follow-up is a human-owned task. An overdue count is a reminder in this workspace, not proof an email was sent. A “won” status is not a verified payment or revenue metric.</p>
  </section>;
}
