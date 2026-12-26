const { TmsClient } = require('../src/tms');
const assert = require('node:assert/strict');
const baseUrl = 'https://d2fx6o52qv8n2b.cloudfront.net';
async function verify() {
  const response = await fetch(baseUrl + '/v1/sandbox/tenants', {
    method: 'POST', headers: {'Content-Type':'application/json'},
    body: JSON.stringify({name:'ndr-rescue-check'}), signal: AbortSignal.timeout(20000)
  });
  console.log('Tenant HTTP', response.status);
  if (!response.ok) throw Error('Tenant unavailable');
  const tenant = await response.json();
  const client = new TmsClient(tenant.api_key || tenant.key, {baseUrl});
  const rows = await client.listNdr({maxPages:2});
  console.log('Distinct shipments across two pages', new Set(rows.map(r=>r.awb)).size);
  assert.equal(new Set(rows.map(r=>r.awb)).size,100);
  const {awb} = await client.getNdr(rows[0].awb);
  const key = crypto.randomUUID();
  for(let i=0;i<2;i++) await client.write(awb,'opt_out',{},key);
  const shipment = await client.getShipment(awb);
  const timeline = shipment.timeline || shipment.data?.timeline || [];
  console.log('Opt-out timeline entries', timeline.filter(e=>/opt.?out/i.test(JSON.stringify(e))).length);
}
verify().catch(e=>{console.error('Check failed', e.name, e.status || e.cause?.code || '');process.exitCode=1});
