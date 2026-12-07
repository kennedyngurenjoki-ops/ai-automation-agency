import { loadConfig } from './config.mjs';
import { Store } from './store.mjs';
import { createApp } from './app.mjs';
import { deliverBatch } from './worker.mjs';

process.umask(0o077);
const config = loadConfig();
const store = new Store(config.dbPath);
store.cleanup(config.retentionDays);
const server = createApp(config, store);
let busy = false;
let stopping = false;
const worker = setInterval(async () => {
  if (busy || stopping) return;
  busy = true;
  try { await deliverBatch(store, config); }
  catch { console.error(JSON.stringify({ event: 'worker.failed', code: 'internal_error' })); }
  finally { busy = false; }
}, config.workerIntervalMs);
const maintenance = setInterval(() => {
  try { store.cleanup(config.retentionDays); }
  catch { console.error(JSON.stringify({ event: 'maintenance.failed' })); }
}, 3600000);
worker.unref(); maintenance.unref();
server.listen(config.port, config.host, () => console.log(JSON.stringify({ event: 'server.started', port: server.address().port, webhookEnabled: config.webhookEnabled })));
async function stop() {
  if (stopping) return;
  stopping = true;
  clearInterval(worker); clearInterval(maintenance);
  const timeout = setTimeout(() => process.exit(1), 20000);
  timeout.unref();
  server.close(async () => {
    while (busy) await new Promise(resolve => setTimeout(resolve, 100));
    store.close(); clearTimeout(timeout);
  });
  server.closeIdleConnections();
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
