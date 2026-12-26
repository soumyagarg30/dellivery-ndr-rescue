const BASE_URL = (process.env.TMS_BASE_URL || 'https://d2fx6o52qv8n2b.cloudfront.net').replace(/\/$/, '');
const MIN_INTERVAL_MS = 2100;
const MAX_ATTEMPTS = 4;
const queues = new Map();
const lastRequestAt = new Map();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function pace(key) {
  const previous = queues.get(key) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => { release = resolve; });
  const queued = previous.then(() => current);
  queues.set(key, queued);
  await previous;
  const wait = MIN_INTERVAL_MS - (Date.now() - (lastRequestAt.get(key) || 0));
  if (wait > 0) await sleep(wait);
  lastRequestAt.set(key, Date.now());
  return () => {
    release();
    if (queues.get(key) === queued) queues.delete(key);
  };
}

function retryDelay(response, attempt) {
  const retryAfter = Number(response?.headers?.get('retry-after'));
  if (Number.isFinite(retryAfter) && retryAfter > 0) return retryAfter * 1000;
  return Math.min(8000, 500 * (2 ** attempt)) + Math.floor(Math.random() * 200);
}

class TmsError extends Error {
  constructor(status, path, message = 'TMS request failed') {
    super(message);
    this.name = 'TmsError';
    this.status = status;
    this.path = path;
  }
}

class TmsClient {
  constructor(apiKey, { baseUrl = BASE_URL } = {}) {
    if (!apiKey) throw new Error('A TMS API key is required');
    this.apiKey = apiKey;
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  async request(path, { method = 'GET', body, idempotencyKey } = {}) {
    const url = new URL(path, `${this.baseUrl}/`);
    let lastError;
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const release = await pace(this.apiKey);
      let response;
      try {
        response = await fetch(url, {
          method,
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            Accept: 'application/json',
            ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
            ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {})
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          signal: AbortSignal.timeout(20000)
        });
      } catch (error) {
        release();
        lastError = error;
        if (attempt === MAX_ATTEMPTS - 1) throw new TmsError(0, path, 'TMS unavailable after retries');
        await sleep(retryDelay(null, attempt));
        continue;
      }
      release();
      if (response.ok) {
        if (response.status === 204) return {};
        return response.json();
      }
      if (response.status !== 429 && response.status < 500) {
        throw new TmsError(response.status, path);
      }
      lastError = new TmsError(response.status, path);
      if (attempt < MAX_ATTEMPTS - 1) await sleep(retryDelay(response, attempt));
    }
    throw lastError || new TmsError(0, path);
  }

  async getNdr(awb) {
    const result = await this.request(`/v1/ndr?awb=${encodeURIComponent(awb)}`);
    const root = result.data || result;
    const candidates = result.ndr || root.ndr || root.items || root.ndrs || root;
    const rows = Array.isArray(candidates) ? candidates : [candidates];
    const event = rows.find((row) => row?.awb === awb) || rows[0];
    if (!event || event.awb !== awb) throw new TmsError(404, '/v1/ndr', 'NDR not found');
    return event;
  }

  async listNdr({ status = 'open', maxPages = 100, onPage } = {}) {
    const events = [];
    let page = 1;
    while (page <= maxPages) {
      const result = await this.request(`/v1/ndr?status=${encodeURIComponent(status)}&page=${page}&per_page=50`);
      const root = result.data || result;
      const rows = root.items || root.ndrs || (Array.isArray(root) ? root : []);
      if (Array.isArray(rows)) events.push(...rows);
      if (rows.length && onPage) await onPage(rows);
      const next = result.next_page ?? root.next_page;
      if (next === null || next === undefined || next === false || rows.length === 0) break;
      if (typeof next === 'number' && next <= page) throw new TmsError(502, '/v1/ndr');
      page = typeof next === 'number' ? next : page + 1;
    }
    return events;
  }

  getShipment(awb) {
    return this.request(`/v1/shipments/${encodeURIComponent(awb)}`);
  }

  checkPincode(pincode) {
    return this.request(`/v1/pincodes/${encodeURIComponent(pincode)}`);
  }

  write(awb, action, payload, idempotencyKey) {
    const endpoints = {
      reattempt: '/reattempt',
      address_update: '/address',
      prepaid: '/payment-mode',
      rto: '/rto',
      opt_out: '/opt-out'
    };
    const body = action === 'prepaid' ? { mode: 'prepaid' } : payload;
    return this.request(`/v1/shipments/${encodeURIComponent(awb)}${endpoints[action]}`, {
      method: 'POST',
      body,
      idempotencyKey
    });
  }
}

module.exports = { TmsClient, TmsError };
