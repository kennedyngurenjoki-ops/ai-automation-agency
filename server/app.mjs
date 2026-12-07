import { createServer } from 'node:http';
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { validateLead, STATUSES, PRIVACY_VERSION } from '../shared/validation.mjs';
import { digest } from './store.mjs';

class HttpError extends Error {
  constructor(status, message, details) { super(message); this.status = status; this.details = details; }
}
const fail = (status, message, details) => { throw new HttpError(status, message, details); };
const MAX_BODY = 16384;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2' };
function readJson(req) {
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') return Promise.reject(new HttpError(415, 'Use application/json.'));
  return new Promise((resolveBody, reject) => {
    let chunks = [], size = 0, done = false;
    if (Number(req.headers['content-length']) > MAX_BODY) { req.resume(); reject(new HttpError(413, 'Request is too large.')); return; }
    req.on('data', chunk => {
      if (done) return;
      size += chunk.length;
      if (size > MAX_BODY) { done = true; chunks = []; reject(new HttpError(413, 'Request is too large.')); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (done) return;
      try {
        const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
        resolveBody(value);
      } catch { reject(new HttpError(400, 'Send a JSON object.')); }
    });
    req.on('error', () => reject(new HttpError(400, 'Incomplete request.')));
  });
}
function cookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').map(s => s.trim().split('=')).filter(a => a.length === 2));
}
function address(req, config) {
  let remote = req.socket.remoteAddress || 'unknown';
  if (remote.startsWith('::ffff:')) remote = remote.slice(7);
  if (!config.trustedProxyIps.includes(remote)) return remote;
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean).at(-1);
  return forwarded && isIP(forwarded) ? forwarded : remote;
}
export function createApp(config, store, { logger = console } = {}) {
  const sessionName = config.production ? '__Host-autoflow_session' : 'autoflow_session';
  const sessionCookie = (token, seconds) => `${sessionName}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${seconds}${config.production ? '; Secure' : ''}`;
  const server = createServer(async (req, res) => {
    const requestId = randomUUID();
    res.setHeader('x-request-id', requestId);
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('x-frame-options', 'DENY');
    res.setHeader('referrer-policy', 'strict-origin-when-cross-origin');
    res.setHeader('permissions-policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('content-security-policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'");
    res.setHeader('cache-control', 'no-store');
    if (config.production) res.setHeader('strict-transport-security', 'max-age=31536000');
    const json = (status, value) => {
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(value));
    };
    const requireOrigin = () => { if (req.headers.origin !== config.publicUrl) fail(403, 'Request origin is not allowed.'); };
    const limit = (kind, max) => {
      const key = createHmac('sha256', config.adminToken).update(`${kind}:${address(req, config)}`).digest('hex');
      const result = store.rateLimit(key, max, config.rateWindowSeconds);
      if (!result.allowed) { res.setHeader('retry-after', result.retryAfter); fail(429, 'Too many requests. Please try again later.'); }
    };
    const sessionHash = () => digest(cookies(req)[sessionName] || '');
    const authenticate = () => { if (!store.hasSession(sessionHash())) fail(401, 'Sign in to continue.'); };
    try {
      const url = new URL(req.url, config.publicUrl);
      const path = url.pathname;
      if (path === '/healthz' && req.method === 'GET') {
        store.db.prepare('SELECT 1').get();
        return json(200, { ok: true });
      }
      if (path === '/api/config' && req.method === 'GET') return json(200, {
        brand: 'AutoFlow', businessName: config.businessName, contactEmail: config.contactEmail,
        setupPrice: config.setupPrice, carePrice: config.carePrice,
        retentionDays: config.retentionDays, privacyVersion: PRIVACY_VERSION
      });
      if (path === '/api/leads' && req.method === 'POST') {
        requireOrigin(); limit('intake', config.publicLimit);
        const input = await readJson(req);
        if (typeof input.website === 'string' && input.website.trim()) return json(202, { accepted: true });
        const validation = validateLead(input);
        if (!validation.valid) fail(422, 'Please check the highlighted fields.', validation.errors);
        const key = req.headers['idempotency-key'];
        if (typeof key !== 'string' || !/^[A-Za-z0-9_-]{16,100}$/.test(key)) fail(400, 'A valid Idempotency-Key header is required.');
        const result = store.createLead(validation.value, key);
        if (result.conflict) fail(409, 'This submission key was already used for different information.');
        return json(result.duplicate ? 200 : 201, { reference: result.id });
      }
      if (path === '/api/admin/session' && req.method === 'POST') {
        requireOrigin(); limit('login', config.loginLimit);
        const body = await readJson(req);
        if (typeof body.token !== 'string' || body.token.length > 256 || !timingSafeEqual(Buffer.from(digest(body.token)), Buffer.from(digest(config.adminToken)))) fail(401, 'Incorrect operator token.');
        const token = randomBytes(32).toString('base64url');
        store.createSession(digest(token), config.sessionSeconds);
        res.setHeader('set-cookie', sessionCookie(token, config.sessionSeconds));
        return json(200, { authenticated: true });
      }
      if (path.startsWith('/api/admin/')) {
        authenticate();
        if (!['GET', 'HEAD'].includes(req.method)) requireOrigin();
        if (path === '/api/admin/session' && req.method === 'GET') return json(200, { authenticated: true });
        if (path === '/api/admin/session' && req.method === 'DELETE') {
          store.deleteSession(sessionHash());
          res.setHeader('set-cookie', sessionCookie('', 0));
          return json(200, { authenticated: false });
        }
        if (path === '/api/admin/summary' && req.method === 'GET') return json(200, { ...store.summary(), webhookEnabled: config.webhookEnabled });
        if (path === '/api/admin/leads' && req.method === 'GET') {
          const status = url.searchParams.get('status') || '';
          const page = Number(url.searchParams.get('page') || '1');
          const limitValue = Number(url.searchParams.get('limit') || '20');
          if ((status && !STATUSES.includes(status)) || !Number.isInteger(page) || page < 1 || page > 100000 || !Number.isInteger(limitValue) || limitValue < 1 || limitValue > 100) fail(400, 'Invalid list filters.');
          return json(200, store.listLeads({ status, page, limit: limitValue }));
        }
        const match = path.match(/^\/api\/admin\/leads\/([a-f0-9-]{36})(\/retry-delivery)?$/);
        if (match) {
          const id = match[1];
          if (!store.getLead(id)) fail(404, 'Lead not found.');
          if (match[2] && req.method === 'POST') {
            if (!store.retryDelivery(id)) fail(409, 'Only exhausted deliveries can be retried.');
            return json(200, { queued: true });
          }
          if (!match[2] && req.method === 'PATCH') {
            const body = await readJson(req);
            if (!STATUSES.includes(body.status)) fail(422, 'Choose a valid lead status.');
            return json(200, store.setStatus(id, body.status));
          }
          if (!match[2] && req.method === 'DELETE') {
            store.deleteLead(id);
            return json(200, { deleted: true });
          }
        }
        fail(404, 'Endpoint not found.');
      }
      if (path.startsWith('/api/')) fail(404, 'Endpoint not found.');
      if (!['GET', 'HEAD'].includes(req.method)) fail(405, 'Method not allowed.');
      const appPaths = ['/', '/onboarding', '/privacy', '/admin'];
      let relative;
      if (appPaths.includes(path)) relative = 'index.html';
      else if (path.startsWith('/assets/') || ['/favicon.svg', '/robots.txt'].includes(path)) relative = decodeURIComponent(path).replace(/^\//, '');
      else fail(404, 'Page not found.');
      const filename = resolve(config.distPath, relative);
      if (!filename.startsWith(config.distPath + sep) || relative.split('/').some(p => p.startsWith('.'))) fail(404, 'Page not found.');
      let contents;
      try {
        if (!(await stat(filename)).isFile()) fail(404, 'Page not found.');
        contents = await readFile(filename);
      } catch (error) {
        if (error instanceof HttpError) throw error;
        fail(relative === 'index.html' ? 503 : 404, relative === 'index.html' ? 'Application assets are not built. Run pnpm build.' : 'Asset not found.');
      }
      if (relative.startsWith('assets/')) res.setHeader('cache-control', 'public, max-age=31536000, immutable');
      if (path === '/admin') res.setHeader('x-robots-tag', 'noindex, nofollow');
      res.writeHead(200, { 'content-type': MIME[extname(filename)] || 'application/octet-stream', 'content-length': contents.length });
      res.end(req.method === 'HEAD' ? undefined : contents);
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      if (status === 500) logger.error(JSON.stringify({ event: 'request.failed', requestId, code: 'internal_error' }));
      json(status, { error: status === 500 ? 'Unable to process this request. Please try again.' : error.message,
        ...(error.details ? { fields: error.details } : {}), requestId });
    }
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  server.keepAliveTimeout = 5000;
  return server;
}
