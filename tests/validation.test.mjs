import test from 'node:test';
import assert from 'node:assert/strict';
import { validateLead, SERVICES } from '../shared/validation.mjs';
import { lead } from './helpers.mjs';

test('normalizes whitespace and email and ignores unexpected fields', () => {
  const result = validateLead(lead({ company: '  Example Studio  ', email: ' OWNER@EXAMPLE.TEST ', admin: true }));
  assert.equal(result.valid, true); assert.equal(result.value.company, 'Example Studio');
  assert.equal(result.value.email, 'owner@example.test'); assert.equal(result.value.admin, undefined);
});
for (const input of [null, [], 'text', 10]) test(`rejects non-object input ${JSON.stringify(input)}`, () => assert.equal(validateLead(input).valid, false));
for (const [field, value] of [['name', 'x'], ['company', 'x'], ['email', 'not-an-email'], ['service', '__proto__'], ['budget', 'millions'], ['message', 'too short'], ['consent', 'true']]) {
  test(`validates ${field}`, () => assert.ok(validateLead(lead({ [field]: value })).errors[field]));
}
test('rejects overlong text and control characters', () => {
  assert.ok(validateLead(lead({ message: 'x'.repeat(3001) })).errors.message);
  assert.ok(validateLead(lead({ company: 'Ex\u0000ample' })).errors.company);
});
test('all advertised service keys are accepted', () => { for (const service of Object.keys(SERVICES)) assert.equal(validateLead(lead({ service })).valid, true); });
