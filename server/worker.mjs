import { createHmac } from 'node:crypto';

export function signPayload(secret, timestamp, body) {
  return 'sha256=' + createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}
export function eventPayload(event) {
  const lead = event.lead;
  return {
    id: event.id, type: event.type, createdAt: event.createdAt, schemaVersion: 1,
    lead: { id: lead.id, company: lead.company, name: lead.name, email: lead.email,
      service: lead.service, budget: lead.budget, message: lead.message,
      consentAt: lead.consentAt, privacyVersion: lead.privacyVersion,
      followupDueAt: lead.followupDueAt }
  };
}
export async function deliverBatch(store, config, { fetchImpl = fetch, now = Date.now, limit = 10 } = {}) {
  if (!config.webhookEnabled) return 0;
  let delivered = 0;
  for (let i = 0; i < limit; i++) {
    const event = store.claimDelivery(now());
    if (!event) break;
    const body = JSON.stringify(eventPayload(event));
    const timestamp = String(Math.floor(now() / 1000));
    try {
      const response = await fetchImpl(config.webhookUrl, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
        headers: { 'content-type': 'application/json', 'x-autoflow-event-id': event.id,
          'x-autoflow-timestamp': timestamp,
          'x-autoflow-signature': signPayload(config.webhookSecret, timestamp, body) },
        body
      });
      await response.body?.cancel();
      if (!response.ok) throw new Error(`http_${response.status}`);
      store.finishDelivery(event, null, now());
      delivered++;
    } catch (error) {
      const reason = /^http_\d{3}$/.test(error.message) ? error.message : 'network_or_timeout';
      store.finishDelivery(event, reason, now());
    }
  }
  return delivered;
}
