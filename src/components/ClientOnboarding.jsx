import React, { useEffect, useRef, useState } from 'react';
import { validateLead, SERVICES, BUDGETS } from '../../shared/validation.mjs';
import { request } from '../api.js';

const STEPS = ['Your business', 'The workflow', 'Review & send'];
const GROUPS = [['company', 'name', 'email'], ['service', 'budget', 'message'], ['consent']];
const blank = { company: '', name: '', email: '', service: 'starter', budget: '', message: '', consent: false, website: '' };
function Field({ id, label, error, hint, children }) {
  return <div className="field"><label htmlFor={id}>{label}</label>{children}{hint && <p className="field-hint" id={`${id}-hint`}>{hint}</p>}{error && <p className="field-error" id={`${id}-error`}>{error}</p>}</div>;
}
export default function ClientOnboarding() {
  const [form, setForm] = useState(() => { const service = new URLSearchParams(window.location.search).get('package'); return { ...blank, service: Object.hasOwn(SERVICES, service || '') ? service : 'starter' }; });
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState('');
  const lastAttempt = useRef(null);
  const successHeading = useRef(null);
  useEffect(() => { if (receipt) successHeading.current?.focus(); }, [receipt]);
  function change(event) {
    const { name, value, checked, type } = event.target;
    setForm(current => ({ ...current, [name]: type === 'checkbox' ? checked : value }));
    setErrors(current => { const next = { ...current }; delete next[name]; return next; });
    setError('');
  }
  function focusField(name) { requestAnimationFrame(() => document.getElementById(name)?.focus()); }
  function next() {
    const validation = validateLead(form);
    const selected = Object.fromEntries(Object.entries(validation.errors).filter(([name]) => GROUPS[step].includes(name)));
    setErrors(selected); setError('');
    if (Object.keys(selected).length) { focusField(Object.keys(selected)[0]); return; }
    setStep(current => Math.min(2, current + 1));
  }
  async function submit(event) {
    event.preventDefault();
    if (step < 2) { next(); return; }
    const validation = validateLead(form);
    if (!validation.valid) {
      setErrors(validation.errors);
      const field = Object.keys(validation.errors)[0];
      setStep(Math.max(0, GROUPS.findIndex(group => group.includes(field))));
      focusField(field); return;
    }
    setBusy(true); setError('');
    const body = JSON.stringify(validation.value);
    if (!lastAttempt.current || lastAttempt.current.body !== body) lastAttempt.current = { body, key: crypto.randomUUID() };
    try {
      const result = await request('/api/leads', { method: 'POST', headers: { 'idempotency-key': lastAttempt.current.key }, body });
      if (!result.reference) throw new Error('Receipt unavailable.');
      setReceipt(result.reference);
    } catch (failure) {
      if (Object.keys(failure.fields || {}).length) {
        setErrors(failure.fields);
        const field = Object.keys(failure.fields)[0];
        setStep(Math.max(0, GROUPS.findIndex(group => group.includes(field))));
        focusField(field);
      }
      setError(`${failure.message} We couldn’t confirm receipt. Retry with the same details to avoid a duplicate enquiry.`);
    } finally { setBusy(false); }
  }
  const attributes = name => ({ id: name, name, value: form[name], onChange: change, 'aria-invalid': Boolean(errors[name]), 'aria-describedby': errors[name] ? `${name}-error` : undefined });
  if (receipt) return <section className="narrow section success-card"><span className="success-icon" aria-hidden="true">✓</span><p className="eyebrow">SAVED SUCCESSFULLY</p><h1 ref={successHeading} tabIndex={-1}>Your enquiry is saved.</h1><p role="status">An operator can now review your workflow. No payment has been taken and no subscription has started.</p><div className="receipt"><span>Your reference</span><code>{receipt}</code></div><p className="muted">Keep this reference if you need to contact us. We’ll review the scope before proposing any paid work.</p><a href="/" className="button secondary">Back to AutoFlow</a></section>;
  return <section className="form-layout container section"><aside className="form-intro"><a href="/" className="text-link">← Back to AutoFlow</a><p className="eyebrow">START WITH ONE WORKFLOW</p><h1>Let’s make<br />the next step clear.</h1><p>Tell us what gets stuck. We’ll use your request to assess fit and discuss a concrete scope.</p><div className="card subtle-card"><h2>Before you send</h2><ul className="check-list"><li>No payment or commitment</li><li>No account required</li><li>Only details needed for this enquiry</li></ul><p className="fine-print">Do not include passwords, API keys, financial account details or sensitive customer records.</p></div></aside>
    <div className="form-panel card"><ol className="progress-steps" aria-label="Enquiry progress">{STEPS.map((title, index) => <li key={title} aria-current={step === index ? 'step' : undefined} className={step >= index ? 'active' : ''}><span>{index < step ? '✓' : index + 1}</span><small>{title}</small></li>)}</ol>
      <form noValidate onSubmit={submit}><fieldset disabled={busy}><legend className="sr-only">{STEPS[step]}</legend><div className="form-heading"><small className="eyebrow">STEP {step + 1} OF 3</small><h2>{STEPS[step]}</h2><p>All visible fields are required.</p></div>
        {Object.keys(errors).length > 0 && <p className="alert error" role="alert">Please check the highlighted fields before continuing.</p>}
        {error && <p className="alert error" role="alert">{error}</p>}
        <div className="honeypot" aria-hidden="true"><label htmlFor="website">Leave this field empty</label><input id="website" name="website" value={form.website} onChange={change} tabIndex={-1} autoComplete="off" /></div>
        {step === 0 && <div className="field-stack"><Field id="company" label="Company name" error={errors.company}><input {...attributes('company')} autoComplete="organization" maxLength={120} required /></Field><Field id="name" label="Your name" error={errors.name}><input {...attributes('name')} autoComplete="name" maxLength={100} required /></Field><Field id="email" label="Work email" error={errors.email}><input {...attributes('email')} type="email" autoComplete="email" maxLength={254} required /></Field></div>}
        {step === 1 && <div className="field-stack"><Field id="service" label="Service" error={errors.service}><select {...attributes('service')} required>{Object.entries(SERVICES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field><Field id="budget" label="Approximate project budget (USD)" error={errors.budget}><select {...attributes('budget')} required><option value="">Choose a range</option>{BUDGETS.map(value => <option key={value}>{value}</option>)}</select></Field><Field id="message" label="What would you like to improve?" error={errors.message} hint="20–3,000 characters. Include the task and tools—not secrets or customer records."><textarea {...attributes('message')} aria-describedby={errors.message ? 'message-hint message-error' : 'message-hint'} rows={6} minLength={20} maxLength={3000} required placeholder="We collect enquiries in a form, copy them into our CRM, then manually remind the sales team…" /></Field></div>}
        {step === 2 && <div className="field-stack"><dl className="review-list"><div><dt>Business</dt><dd>{form.company}</dd></div><div><dt>Contact</dt><dd>{form.name}<br />{form.email}</dd></div><div><dt>Service</dt><dd>{SERVICES[form.service]}</dd></div><div><dt>Budget</dt><dd>{form.budget}</dd></div><div><dt>The workflow</dt><dd className="preserve-lines">{form.message}</dd></div></dl><div className="field"><label className="checkbox-label" htmlFor="consent"><input id="consent" name="consent" type="checkbox" checked={form.consent} onChange={change} aria-invalid={Boolean(errors.consent)} aria-describedby={errors.consent ? 'consent-error' : undefined} required /><span>I’ve read the <a href="/privacy" target="_blank" rel="noreferrer">privacy notice (opens in a new tab)</a> and agree to be contacted about this request.</span></label>{errors.consent && <p id="consent-error" className="field-error">{errors.consent}</p>}</div></div>}
        <div className="form-actions">{step > 0 ? <button type="button" className="button secondary" onClick={() => { setStep(step - 1); setErrors({}); setError(''); }}>Back</button> : <span />}<button className="button primary" type="submit">{busy ? 'Saving enquiry…' : step < 2 ? 'Continue →' : 'Send enquiry'}</button></div><p className="fine-print">Your details stay in this page until you send them. No draft is saved to browser storage.</p>
      </fieldset></form>
    </div>
  </section>;
}
