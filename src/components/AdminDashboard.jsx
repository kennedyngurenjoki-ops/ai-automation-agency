import React, { useEffect, useState } from 'react';
import { request, dateTime } from '../api.js';
import { SERVICES, STATUSES } from '../../shared/validation.mjs';

const titleCase = value => value.charAt(0).toUpperCase() + value.slice(1);
export default function AdminDashboard() {
  const [auth, setAuth] = useState('checking');
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState('');
  const [list, setList] = useState({ items: [], total: 0, limit: 20 });
  const [summary, setSummary] = useState(null);
  useEffect(() => { let active = true; request('/api/admin/session').then(() => { if (active) setAuth('yes'); }).catch(() => { if (active) setAuth('no'); }); return () => { active = false; }; }, []);
  async function reload() {
    setBusy(true); setError('');
    try {
      const [leads, counts] = await Promise.all([request(`/api/admin/leads?page=${page}&status=${encodeURIComponent(filter)}`), request('/api/admin/summary')]);
      setList(leads); setSummary(counts);
    } catch (failure) { setError(failure.message); if (failure.status === 401) setAuth('no'); }
    finally { setBusy(false); }
  }
  useEffect(() => { if (auth === 'yes') reload(); }, [auth, page, filter]);
  async function login(event) {
    event.preventDefault(); setBusy(true); setError('');
    try { await request('/api/admin/session', { method: 'POST', body: JSON.stringify({ token }) }); setToken(''); setAuth('yes'); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  async function logout() {
    setBusy(true);
    try { await request('/api/admin/session', { method: 'DELETE' }); setAuth('no'); setList({ items: [], total: 0, limit: 20 }); setSummary(null); setError(''); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  async function action(path, options) {
    setBusy(true); setError('');
    try { await request(path, options); await reload(); }
    catch (failure) { setError(failure.message); if (failure.status === 401) setAuth('no'); }
    finally { setBusy(false); }
  }
  if (auth === 'checking') return <section className="narrow section" role="status">Checking operator session…</section>;
  if (auth !== 'yes') return <section className="narrow section"><p className="eyebrow">OPERATOR ACCESS</p><h1>Keep the next<br />step moving.</h1><p className="muted">Use the operator token configured on the server. It is not saved in browser storage.</p><form className="card login-card" onSubmit={login}>{error && <p className="alert error" role="alert">{error}</p>}<div className="field"><label htmlFor="operator-token">Operator token</label><input id="operator-token" type="password" value={token} onChange={event => setToken(event.target.value)} autoComplete="current-password" required maxLength={256} disabled={busy} /></div><button className="button primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button></form></section>;
  const count = Object.values(summary?.counts || {}).reduce((a, b) => a + b, 0);
  const pages = Math.max(1, Math.ceil(list.total / list.limit));
  return <section className="container section dashboard"><div className="dashboard-heading"><div><p className="eyebrow">OPERATOR WORKSPACE</p><h1>Enquiry pipeline</h1><p className="muted">Review the request. Own the next action.</p></div><div className="actions"><button className="button secondary small" onClick={reload} disabled={busy}>Refresh</button><button className="button secondary small" onClick={logout} disabled={busy}>Sign out</button></div></div>
    {error && <p className="alert error" role="alert">{error}</p>}
    {summary && !summary.webhookEnabled && <p className="alert warning">Webhook delivery is paused. Enquiries are saved here, but the app has not sent a notification. Follow-up is an operator task, not an automatic customer message.</p>}
    <div className="metrics-grid"><div className="card"><span>Total enquiries</span><strong>{count}</strong></div><div className="card"><span>New to review</span><strong>{summary?.counts.new || 0}</strong></div><div className="card"><span>Follow-ups overdue</span><strong>{summary?.overdue || 0}</strong></div><div className="card"><span>Won · manually marked</span><strong>{summary?.counts.won || 0}</strong></div></div>
    <div className="list-toolbar"><div className="field"><label htmlFor="filter">Filter by status</label><select id="filter" value={filter} disabled={busy} onChange={event => { setPage(1); setFilter(event.target.value); }}><option value="">All statuses</option>{STATUSES.map(value => <option key={value} value={value}>{titleCase(value)}</option>)}</select></div><p className="muted" role="status">{busy ? 'Updating…' : `${list.total} matching enquiries`}</p></div>
    {!busy && !list.items.length && <div className="card empty-state"><h2>No enquiries here yet.</h2><p>New submissions appear after they are saved successfully.</p></div>}
    <div className="lead-list">{list.items.map(lead => <article className="card lead-card" key={lead.id}><div className="lead-top"><div><span className="pill">{SERVICES[lead.service]}</span><h2>{lead.company}</h2><p>{lead.name} · <a href={`mailto:${encodeURIComponent(lead.email)}`}>{lead.email}</a></p></div><div className="field"><label htmlFor={`status-${lead.id}`}>Status for {lead.company}</label><select id={`status-${lead.id}`} value={lead.status} disabled={busy} onChange={event => action(`/api/admin/leads/${lead.id}`, { method: 'PATCH', body: JSON.stringify({ status: event.target.value }) })}>{STATUSES.map(value => <option key={value} value={value}>{titleCase(value)}</option>)}</select></div></div><p className="preserve-lines lead-message">{lead.message}</p><div className="lead-meta"><span>Budget: {lead.budget}</span><span>Received: {dateTime(lead.createdAt)}</span><span className={!lead.followupCompletedAt && Date.parse(lead.followupDueAt) < Date.now() ? 'overdue' : ''}>Follow-up: {lead.followupCompletedAt ? 'Completed' : dateTime(lead.followupDueAt)}</span><span>Webhook: {lead.deliveryState} · {lead.deliveryAttempts} attempts{lead.deliveryError ? ` · ${lead.deliveryError}` : ''}</span></div><div className="lead-bottom"><code title="Enquiry reference">{lead.id}</code><div className="actions">{lead.deliveryState === 'dead' && <button className="button secondary small" disabled={busy} onClick={() => action(`/api/admin/leads/${lead.id}/retry-delivery`, { method: 'POST' })}>Requeue webhook</button>}<button className="button danger small" disabled={busy} onClick={() => { if (window.confirm('Permanently delete this enquiry and its pending deliveries? This cannot be undone.')) action(`/api/admin/leads/${lead.id}`, { method: 'DELETE' }); }}>Delete enquiry</button></div></div></article>)}</div>
    <nav className="pagination" aria-label="Enquiry pages"><button className="button secondary small" disabled={busy || page <= 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page} of {pages}</span><button className="button secondary small" disabled={busy || page >= pages} onClick={() => setPage(page + 1)}>Next</button></nav>
  </section>;
}
