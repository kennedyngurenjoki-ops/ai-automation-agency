import { test, expect } from '@playwright/test';
const TOKEN = 'autoflow-test-only-operator-token-not-for-production';
async function completeBusiness(page, company) {
  await page.getByLabel('Company name', { exact: true }).fill(company);
  await page.getByLabel('Your name', { exact: true }).fill('Example Owner');
  await page.getByLabel('Work email', { exact: true }).fill('owner@example.test');
  await page.getByRole('button', { name: 'Continue →', exact: true }).click();
}
async function completeWorkflow(page) {
  await page.getByLabel('Approximate project budget (USD)', { exact: true }).selectOption('$750–$1,500');
  await page.getByLabel('What would you like to improve?', { exact: true }).fill('Move our website enquiries into the CRM and create a follow-up task.');
  await page.getByRole('button', { name: 'Continue →', exact: true }).click();
}
test('landing page has real package links and fits the viewport', async ({ page }, info) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('/'); await expect(page.getByRole('heading', { level: 1 })).toContainText('Less chasing.');
  await expect(page.getByRole('link', { name: 'Discuss a setup' })).toHaveAttribute('href', '/onboarding?package=starter');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  expect(errors).toEqual([]);
  await page.screenshot({ path: info.outputPath('landing.png'), fullPage: true });
});
test('wizard blocks missing data and preserves it when going back', async ({ page }) => {
  await page.goto('/onboarding'); await page.getByRole('button', { name: 'Continue →', exact: true }).click();
  await expect(page.getByText('Company name must be 2–120 characters.')).toBeVisible();
  await completeBusiness(page, 'Example Back Navigation');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByLabel('Company name', { exact: true })).toHaveValue('Example Back Navigation');
});
test('consented enquiry is saved and visible only after operator login', async ({ page }, info) => {
  const company = `Example Journey ${info.project.name}`;
  await page.goto('/onboarding?package=starter'); await completeBusiness(page, company); await completeWorkflow(page);
  await page.getByRole('button', { name: 'Send enquiry', exact: true }).click();
  await expect(page.getByText('Please read the privacy notice and agree to contact about this request.')).toBeVisible();
  await page.getByRole('checkbox').check(); await page.getByRole('button', { name: 'Send enquiry', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your enquiry is saved.' })).toBeVisible();
  await expect(page.locator('.receipt code')).toHaveText(/^[a-f0-9-]{36}$/);
  await page.goto('/admin'); await expect(page.getByLabel('Operator token')).toBeVisible();
  await page.getByLabel('Operator token').fill(TOKEN); await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Enquiry pipeline' })).toBeVisible();
  const card = page.locator('article.lead-card').filter({ has: page.getByRole('heading', { name: company, exact: true }) });
  await expect(card).toBeVisible(); await card.getByRole('combobox').selectOption('qualified');
  await expect(card.getByRole('combobox')).toHaveValue('qualified');
  await expect(card.getByText('Follow-up: Completed', { exact: true })).toBeVisible();
  page.once('dialog', dialog => dialog.accept()); await card.getByRole('button', { name: 'Delete enquiry' }).click();
  await expect(page.getByRole('heading', { name: company, exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Sign out' }).click(); await expect(page.getByLabel('Operator token')).toBeVisible();
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});
test('failed submission never displays a false success', async ({ page }) => {
  await page.route('**/api/leads', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Test service unavailable.' }) }));
  await page.goto('/onboarding'); await completeBusiness(page, 'Example Failed Submission'); await completeWorkflow(page);
  await page.getByRole('checkbox').check(); await page.getByRole('button', { name: 'Send enquiry', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('couldn’t confirm receipt');
  await expect(page.getByRole('heading', { name: 'Your enquiry is saved.' })).toHaveCount(0);
});
test('retrying an interrupted submission reuses its idempotency key', async ({ page }) => {
  const keys = []; let attempt = 0;
  await page.route('**/api/leads', route => {
    keys.push(route.request().headers()['idempotency-key']); attempt++;
    return route.fulfill({ status: attempt === 1 ? 503 : 201, contentType: 'application/json', body: JSON.stringify(attempt === 1 ? { error: 'Retry test.' } : { reference: '12345678-1234-1234-1234-123456789012' }) });
  });
  await page.goto('/onboarding'); await completeBusiness(page, 'Example Retry'); await completeWorkflow(page); await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Send enquiry', exact: true }).click(); await expect(page.getByRole('alert')).toBeVisible();
  await page.getByRole('button', { name: 'Send enquiry', exact: true }).click(); await expect(page.getByRole('heading', { name: 'Your enquiry is saved.' })).toBeVisible();
  expect(keys).toHaveLength(2); expect(keys[0]).toBe(keys[1]);
});
test('privacy explains retention and public pages do not persist drafts', async ({ page }) => {
  await page.goto('/privacy'); await expect(page.getByRole('heading', { name: 'Storage, access and retention' })).toBeVisible();
  await expect(page.getByText(/automatically removed after 90 days/)).toBeVisible();
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});
