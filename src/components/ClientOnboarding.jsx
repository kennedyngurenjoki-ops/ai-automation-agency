import React, { useEffect, useRef, useState } from 'react';
import { BUDGETS, SERVICES, validateLead } from '../../shared/validation.mjs';

const STEP_FIELDS = [['company', 'name', 'email', 'service'], ['message', 'budget'], ['consent']];
export default function ClientOnboarding({ config }) {
  const requested = new URLSearchParams(window.location.search).get('service');
  const [values, setValues] = useState({ company: '', name: '', email: '', service: Object.hasOwn(SERVICES, requested || '') ? requested : '', budget: '', message: '', consent: false, website: '' });
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const [reference, setReference] = useState('');
  const request = useRef(null);
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus(); }, [step, reference]);
  function update(event) {
    const { name, value, checked, type } = event.target;
    setValues(current => ({ ...current, [name]: type === 'checkbox' ? checked : value }));
    setErrors(current => ({ ...current, [name]: undefined }));
    setFailure('');
  }
  function focusError(fields) { requestAnimationFrame(() => document.getElementById(Object.keys(fields)[0])?.focus()); }
  async function submit(event) {
    event.preventDefault();
    setFailure('');
    const validation = validateLead(values);
    const visible = step < 2 ? Object.fromEntries(Object.entries(validation.errors).filter(([key]) => STEP_FIELDS[step].includes(key))) : validation.errors;
    if (Object.keys(visible).length) {
      setErrors(visible);
      const targetStep = STEP_FIELDS.findIndex(fields => fields.includes(Object.keys(visible)[0]));
      if (targetStep >= 0) setStep(targetStep);
      focusError(visible); return;
    }
    if (step < 2) { setErrors({}); setStep(current => current + 1); return; }
    const body = JSON.stringify(validation.value);
    if (!request.current || request.current.body !== body) request.current = { body, key: crypto.randomUUID() };
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    setBusy(true);
    try {
      const response = await fetch('/api/leads', { method: 'POST', credentials: 'same-origin', signal: controller.signal, headers: { 'Content-Type': 'application/json', 'Idempotency-Key': request.current.key }, body });
      const data = await response.json();
      if (!response.ok || typeof data.reference !== 'string') {
        if (data.fields) {
          setErrors(data.fields);
          const field = Object.keys(data.fields)[0];
          const targetStep = STEP_FIELDS.findIndex(fields => fields.includes(field));
          if (targetStep >= 0) setStep(targetStep);
          focusError(data.fields);
        }
        throw new Error(data.error || 'The inquiry was not confirmed. Please try again.');
      }
      setReference(data.reference);
      setValues({ company: '', name: '', email: '', service: '', budget: '', message: '', consent: false, website: '' });
    } catch (error) {
      setFailure(error.name === 'AbortError' || error instanceof TypeError ? 'The connection was interrupted. Your entries are still here. Retry to check or complete the same submission without creating a duplicate.' : error.message);
    } finally { clearTimeout(timeout); setBusy(false); }
  }
  const field = (name, label, extra = {}) => <div className="field"><label htmlFor={name}>{label}</label><input id={name} name={name} value={values[name]} onChange={update} aria-invalid={Boolean(errors[name])} aria-describedby={errors[name] ? `${name}-error` : undefined} {...extra} />{errors[name] && <p className="field-error" id={`${name}-error`}>{errors[name]}</p>}</div>;
  if (reference) return <section className="section narrow"><div className="success-mark" aria-hidden="true">✓</div><p className="eyebrow">Safely received</p><h1 className="page-title" tabIndex={-1} ref={heading}>Your inquiry is in.</h1><p role="status">The details have been saved for operator review. This is not a booking or a payment.</p><div className="reference-box">Your reference <code>{reference}</code></div><p>Keep this reference for any follow-up.{config.contactEmail && <> Contact us at <a href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a>.</>}</p><a className="button" href="/">Back to AutoFlow</a></section>;
  return <section className="section narrow"><a className="back-link" href="/">← Back to AutoFlow</a><p className="eyebrow">Start with the process, not the software</p><h1 className="page-title" ref={heading} tabIndex={-1}>Tell us about your workflow.</h1><p>Share enough to assess a useful starting point. Do not include passwords, API keys, payment details or sensitive customer records.</p><ol className="form-progress" aria-label="Inquiry steps">{['Your business', 'The workflow', 'Review & send'].map((label, index) => <li key={label} className={index === step ? 'current' : ''} aria-current={index === step ? 'step' : undefined}><span>{index + 1}</span>{label}</li>)}</ol>
    {failure && <div className="notice error" role="alert">{failure}</div>}
    {Object.values(errors).some(Boolean) && <p className="field-error" role="alert">Please check the highlighted fields.</p>}
    <form className="form-card" onSubmit={submit} noValidate aria-busy={busy}><fieldset disabled={busy}><legend className="sr-only">{['Your business', 'The workflow', 'Review and consent'][step]}</legend>
      <div className="honeypot" aria-hidden="true"><label htmlFor="website">Leave this field empty</label><input id="website" name="website" tabIndex={-1} autoComplete="off" value={values.website} onChange={update} /></div>
      {step === 0 && <>{field('company', 'Company or trading name', { autoComplete: 'organization', maxLength: 120 })}<div className="two-columns">{field('name', 'Your name', { autoComplete: 'name', maxLength: 100 })}{field('email', 'Email address', { type: 'email', autoComplete: 'email', maxLength: 254 })}</div><div className="field"><label htmlFor="service">What would you like help with?</label><select id="service" name="service" value={values.service} onChange={update} aria-invalid={Boolean(errors.service)} aria-describedby={errors.service ? 'service-error' : undefined}><option value="">Choose a service</option>{Object.entries(SERVICES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>{errors.service && <p id="service-error" className="field-error">{errors.service}</p>}</div></>}
      {step === 1 && <><div className="field"><label htmlFor="message">Which handoff would you like to improve?</label><p id="message-hint" className="hint">What starts the process, which tools are involved, and what should happen next? 20–3,000 characters.</p><textarea id="message" name="message" rows={6} maxLength={3000} value={values.message} onChange={update} aria-invalid={Boolean(errors.message)} aria-describedby={`message-hint${errors.message ? ' message-error' : ''}`} />{errors.message && <p id="message-error" className="field-error">{errors.message}</p>}</div><div className="field"><label htmlFor="budget">Approximate setup budget (USD)</label><select id="budget" name="budget" value={values.budget} onChange={update} aria-invalid={Boolean(errors.budget)} aria-describedby={errors.budget ? 'budget-error' : undefined}><option value="">Choose a range</option>{BUDGETS.map(budget => <option key={budget}>{budget}</option>)}</select>{errors.budget && <p id="budget-error" className="field-error">{errors.budget}</p>}</div></>}
      {step === 2 && <><h2 className="form-heading">Check the handoff.</h2><dl className="review-list"><div><dt>Business</dt><dd>{values.company}</dd></div><div><dt>Contact</dt><dd>{values.name} · {values.email}</dd></div><div><dt>Service</dt><dd>{SERVICES[values.service]}</dd></div><div><dt>Setup budget</dt><dd>{values.budget}</dd></div><div><dt>Workflow</dt><dd className="preserve-lines">{values.message}</dd></div></dl><div className="consent-row"><input id="consent" name="consent" type="checkbox" checked={values.consent} onChange={update} aria-invalid={Boolean(errors.consent)} aria-describedby={errors.consent ? 'consent-error' : undefined} /><label htmlFor="consent">I have read the <a href="/privacy" target="_blank" rel="noopener noreferrer">privacy notice (opens in a new tab)</a> and agree to storage and contact about this inquiry. This is not consent to marketing.</label></div>{errors.consent && <p id="consent-error" className="field-error">{errors.consent}</p>}<p className="fine-print">Inquiries are normally retained for up to {config.retentionDays} days. No payment is taken and no contract is formed by submitting.</p></>}
      <div className="form-actions">{step > 0 && <button className="secondary" type="button" onClick={() => { setErrors({}); setFailure(''); setStep(current => current - 1); }}>Back</button>}<button type="submit">{busy ? 'Saving inquiry…' : step < 2 ? 'Continue →' : 'Send inquiry'}</button></div>
    </fieldset></form></section>;
}
