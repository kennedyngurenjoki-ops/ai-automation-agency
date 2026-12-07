import { isIP } from 'node:net';
import { resolve } from 'node:path';
import { EMAIL_PATTERN } from '../shared/validation.mjs';

function integer(env, key, fallback, min, max) {
  const value = env[key] === undefined || env[key] === '' ? fallback : Number(env[key]);
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${key} must be an integer from ${min} to ${max}`);
  return value;
}
function flag(env, key) {
  if (env[key] && !['true', 'false'].includes(env[key])) throw new Error(`${key} must be true or false`);
  return env[key] === 'true';
}
export function loadConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  const publicUrl = new URL(env.PUBLIC_URL || 'http://localhost:3000');
  if (publicUrl.pathname !== '/' || publicUrl.search || publicUrl.hash || publicUrl.username || publicUrl.password) throw new Error('PUBLIC_URL must be an origin without a path or credentials');
  if (!['http:', 'https:'].includes(publicUrl.protocol) || (production && publicUrl.protocol !== 'https:')) throw new Error('Production PUBLIC_URL requires HTTPS');
  const adminToken = env.ADMIN_TOKEN || '';
  if (adminToken.length < 32 || adminToken.length > 256) throw new Error('Set ADMIN_TOKEN to a random secret of 32–256 characters');
  const contactEmail = (env.PUBLIC_CONTACT_EMAIL || '').trim();
  const businessName = (env.BUSINESS_NAME || '').trim();
  if (contactEmail && (!EMAIL_PATTERN.test(contactEmail) || contactEmail.length > 254)) throw new Error('PUBLIC_CONTACT_EMAIL is invalid');
  if (businessName.length > 120) throw new Error('BUSINESS_NAME is too long');
  if (production && (!contactEmail || businessName.length < 2)) throw new Error('Set BUSINESS_NAME and PUBLIC_CONTACT_EMAIL before public launch');
  const trustedProxyIps = (env.TRUSTED_PROXY_IPS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (trustedProxyIps.some(ip => !isIP(ip))) throw new Error('TRUSTED_PROXY_IPS must contain exact IP addresses');
  const webhookEnabled = flag(env, 'ENABLE_WEBHOOK_DELIVERY');
  const webhookUrl = env.WEBHOOK_URL || '';
  if (webhookUrl) {
    const url = new URL(webhookUrl);
    if (url.username || url.password || url.hash || (url.protocol !== 'https:' && !(env.NODE_ENV === 'test' && url.protocol === 'http:'))) throw new Error('WEBHOOK_URL must use HTTPS without credentials or fragments');
  }
  if (webhookEnabled && (!webhookUrl || (env.WEBHOOK_SECRET || '').length < 32)) throw new Error('Webhook delivery requires WEBHOOK_URL and a WEBHOOK_SECRET of at least 32 characters');
  return {
    production, publicUrl: publicUrl.origin, adminToken, contactEmail, businessName,
    port: integer(env, 'PORT', 4000, 0, 65535), host: env.HOST || '127.0.0.1',
    dbPath: env.DB_PATH || resolve('data/autoflow.sqlite'), distPath: resolve(env.DIST_PATH || 'dist'),
    trustedProxyIps, webhookEnabled, webhookUrl, webhookSecret: env.WEBHOOK_SECRET || '',
    retentionDays: integer(env, 'LEAD_RETENTION_DAYS', 90, 1, 365),
    setupPrice: integer(env, 'SETUP_PRICE_USD', 750, 1, 1000000),
    carePrice: integer(env, 'CARE_PRICE_USD', 150, 1, 1000000),
    sessionSeconds: 8 * 60 * 60, publicLimit: 10, loginLimit: 5,
    rateWindowSeconds: 15 * 60, workerIntervalMs: 15000
  };
}
