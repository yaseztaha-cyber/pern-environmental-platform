/**
 * Webhook Dispatcher — delivers event payloads to registered webhook URLs
 * with HMAC-SHA256 signing and exponential-backoff retry.
 */

const crypto = require('crypto');
const fetch = require('node-fetch');
const logger = require('../utils/logger');

// In-memory webhook registrations (persisted would go to DB in production)
const webhooks = new Map();
let idCounter = 1;

function generateId() {
  return `wh-${Date.now()}-${idCounter++}`;
}

function signPayload(payload, secret) {
  const hmac = crypto.createHmac('sha256', secret);
  hmac.update(typeof payload === 'string' ? payload : JSON.stringify(payload));
  return hmac.digest('hex');
}

async function dispatchWithRetry(url, headers, body, retries = 3) {
  let lastError;
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: typeof body === 'string' ? body : JSON.stringify(body),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (response.ok) {
        logger.info('[Webhook] Delivery successful', { url, attempt: attempt + 1 });
        return { success: true, status: response.status };
      }
      lastError = new Error(`HTTP ${response.status}`);
      logger.warn('[Webhook] Delivery failed', { url, status: response.status, attempt: attempt + 1 });
    } catch (err) {
      lastError = err;
      logger.warn('[Webhook] Delivery error', { url, error: err.message, attempt: attempt + 1 });
    }
    // Exponential backoff: 1s, 2s, 4s
    if (attempt < retries - 1) {
      await new Promise(resolve => setTimeout(resolve, 1000 * Math.pow(2, attempt)));
    }
  }
  logger.error('[Webhook] Delivery exhausted', { url, error: lastError?.message });
  return { success: false, error: lastError?.message };
}

function registerWebhook({ url, events = [], secret = '' }) {
  const id = generateId();
  const webhook = {
    id,
    url,
    events,
    secret: secret || crypto.randomBytes(32).toString('hex'),
    createdAt: new Date().toISOString(),
    enabled: true,
  };
  webhooks.set(id, webhook);
  return webhook;
}

function removeWebhook(id) {
  return webhooks.delete(id);
}

function getWebhook(id) {
  return webhooks.get(id) || null;
}

function listWebhooks() {
  return Array.from(webhooks.values());
}

async function dispatchEvent(eventType, payload) {
  const matched = Array.from(webhooks.values()).filter(
    wh => wh.enabled && (wh.events.length === 0 || wh.events.includes(eventType))
  );

  if (matched.length === 0) return;

  const body = JSON.stringify({
    event: eventType,
    timestamp: new Date().toISOString(),
    data: payload,
  });

  const results = await Promise.allSettled(
    matched.map(async (wh) => {
      const signature = signPayload(body, wh.secret);
      return dispatchWithRetry(wh.url, {
        'Content-Type': 'application/json',
        'X-Webhook-Signature': signature,
        'X-Webhook-Event': eventType,
      }, body, 3);
    })
  );

  return results.map((r, i) => ({
    webhookId: matched[i].id,
    url: matched[i].url,
    ...(r.status === 'fulfilled' ? r.value : { success: false, error: r.reason?.message }),
  }));
}

async function sendTestPayload(webhookId) {
  const wh = webhooks.get(webhookId);
  if (!wh) return { error: 'Webhook not found' };

  const body = JSON.stringify({
    event: 'webhook.test',
    timestamp: new Date().toISOString(),
    data: { message: 'This is a test webhook delivery from PERN Platform' },
  });

  const signature = signPayload(body, wh.secret);
  return dispatchWithRetry(wh.url, {
    'Content-Type': 'application/json',
    'X-Webhook-Signature': signature,
    'X-Webhook-Event': 'webhook.test',
  }, body, 1);
}

module.exports = {
  registerWebhook,
  removeWebhook,
  getWebhook,
  listWebhooks,
  dispatchEvent,
  sendTestPayload,
};
