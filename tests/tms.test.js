const test = require('node:test');
const assert = require('node:assert/strict');
const { TmsClient } = require('../src/tms');

test('retries transient TMS errors with the same idempotency key', async () => {
  const originalFetch = global.fetch;
  const originalNow = Date.now;
  let calls = 0;
  let clock = 1_000_000;
  Date.now = () => { clock += 3000; return clock; };
  global.fetch = async (_url, options) => {
    calls += 1;
    assert.equal(options.headers['Idempotency-Key'], 'ndr:test:reattempt:stable');
    if (calls === 1) return new Response('temporary failure', { status: 500 });
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    const client = new TmsClient('retry-test-key', { baseUrl: 'http://tms.test' });
    const result = await client.write('AWB-1', 'reattempt', { date: '2026-12-26', slot: 'morning' }, 'ndr:test:reattempt:stable');
    assert.deepEqual(result, { ok: true });
    assert.equal(calls, 2);
  } finally {
    global.fetch = originalFetch;
    Date.now = originalNow;
  }
});

test('follows paginated NDR results through the final page', async () => {
  const originalFetch = global.fetch;
  const originalNow = Date.now;
  let page = 0;
  let clock = 2_000_000;
  Date.now = () => { clock += 3000; return clock; };
  global.fetch = async (url) => {
    page += 1;
    const requestedPage = new URL(url).searchParams.get('page');
    assert.equal(Number(requestedPage), page);
    const next_page = page === 2 ? null : page + 1;
    return new Response(JSON.stringify({ items: [{ awb: `AWB-${page}` }], next_page }), { status: 200 });
  };
  try {
    const rows = await new TmsClient('pages-test-key', { baseUrl: 'http://tms.test' }).listNdr();
    assert.deepEqual(rows.map((row) => row.awb), ['AWB-1', 'AWB-2']);
    assert.equal(page, 2);
  } finally {
    global.fetch = originalFetch;
    Date.now = originalNow;
  }
});
