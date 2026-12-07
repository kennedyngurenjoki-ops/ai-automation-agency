export const SERVICES = Object.freeze({
  starter: 'Lead-to-CRM setup',
  care: 'Automation care',
  custom: 'Custom workflow'
});
export const BUDGETS = Object.freeze(['Under $750', '$750–$1,500', '$1,500–$3,000', '$3,000+', 'Not sure yet']);
export const STATUSES = Object.freeze(['new', 'contacted', 'qualified', 'won', 'lost']);
export const PRIVACY_VERSION = '2026-12-v1';
export const EMAIL_PATTERN = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

function clean(value) {
  return typeof value === 'string' ? value.trim().replace(/\r\n/g, '\n') : '';
}

export function validateLead(input) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const value = {
    company: clean(source.company),
    name: clean(source.name),
    email: clean(source.email).toLowerCase(),
    service: clean(source.service),
    budget: clean(source.budget),
    message: clean(source.message),
    consent: source.consent === true,
    website: clean(source.website)
  };
  const errors = {};
  for (const [field, min, max, label] of [
    ['company', 2, 120, 'Company name'],
    ['name', 2, 100, 'Your name'],
    ['message', 20, 3000, 'Workflow description']
  ]) {
    if (value[field].length < min || value[field].length > max) {
      errors[field] = `${label} must be ${min}–${max} characters.`;
    } else if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value[field])) {
      errors[field] = `${label} contains unsupported characters.`;
    }
  }
  if (value.email.length > 254 || !EMAIL_PATTERN.test(value.email)) errors.email = 'Enter a valid email address.';
  if (!Object.hasOwn(SERVICES, value.service)) errors.service = 'Choose a service.';
  if (!BUDGETS.includes(value.budget)) errors.budget = 'Choose an approximate budget.';
  if (!value.consent) errors.consent = 'Please read the privacy notice and agree to contact about this request.';
  if (value.website.length > 500) errors.website = 'Invalid form submission.';
  return { value, errors, valid: Object.keys(errors).length === 0 };
}
