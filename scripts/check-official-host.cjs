// Explicit opt-in for the dedicated test tenant only. Uses synthetic sandbox rows.
const {TmsClient}=require('../src/tms');
const {localDate,effectiveDayOffset}=require('../src/agent');
const {setTimeout:wait}=require('node:timers/promises');
const assert=require('node:assert/strict');
const key=process.env.TMS_API_KEY;
const origin='https://dellivery-ndr-rescue-h81r.onrender.com/api/eval/conversations';
async function post(path,body) {
  const r=await fetch(origin+path,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(90000)});
  if(!r.ok) throw Object.assign(Error('API failed'),{status:r.status});
  return r.json();
}
async function run(){
  assert.ok(key);
  const tms=new TmsClient(key,{baseUrl:'https://d2fx6o52qv8n2b.cloudfront.net'});
  const rows=await tms.listNdr({maxPages:2});
  assert.equal(new Set(rows.map(x=>x.awb)).size,100);
  console.log('Pagination verified: 100 distinct shipments');
  const cases=[
    ['reattempt','CUSTOMER_NOT_REACHABLE','tomorrow evening'],
    ['address','ADDRESS_ISSUE','Flat 12, Lake Road, near Central Library, pin '],
    ['prepaid','COD_NOT_READY','pay online'],
    ['rto','CUSTOMER_REFUSED','return this order'],
    ['stop','FUTURE_DELIVERY_REQUESTED','STOP']
  ];
  for (const [action,reason,text] of cases) {
    try {
      const row=rows.slice(50).find(x=>x.reason_code===reason);
      const {awb}=row;
      const before=await tms.getShipment(awb);
      if(action==='address') assert.equal((await tms.checkPincode(row.address.pincode)).serviceable,true);
      await wait(2200);
      const start=await post('',{awb,tms_api_key:key});
      assert.ok(start.messages[0].text);
      const path='/'+start.conversation_id+'/messages';
      const first=await post(path,{text:text+(action==='address'?row.address.pincode:'')});
      if(action!=='stop') {
        assert.ok(first.messages[0]?.text);
        const interim=await tms.getShipment(awb);
        assert.equal(interim.timeline.length,before.timeline.length);
        await wait(2200);
        await post(path,{text:'yes'});
        await post(path,{text:'yes'});
      } else {
        assert.equal(first.messages.length,0);
        assert.equal((await post(path,{text:'hi'})).messages.length,0);
      }
      await wait(2200);
      const after=await tms.getShipment(awb);
      console.log(action,'event delta',after.timeline.length-before.timeline.length,'new events',after.timeline.slice(before.timeline.length).map(x=>String(x.event).replace(/[^a-z_.-]/gi,'').slice(0,45)));
      assert.equal(after.timeline.length-before.timeline.length,1);
      if(action==='reattempt') {
        assert.equal(after.next_attempt.date,localDate(effectiveDayOffset(1)));
        assert.equal(after.next_attempt.slot,'evening');
        assert.equal(after.timeline.length-before.timeline.length,1);
      }
      if(action==='address') {
        assert.equal(after.address.line1,'Flat 12, Lake Road');
        assert.equal(after.address.landmark,'Central Library');
        assert.equal(after.address.pincode,row.address.pincode);
      }
      if(action==='prepaid') assert.equal(after.timeline.at(-1).event,'PAYMENT_LINK_SENT');
      if(action==='rto') assert.match(after.status,/rto|return/i);
      if(action==='stop') assert.equal(after.opted_out,true);
      console.log(action,'verified');
    } catch(e) {console.error(action,e.name,e.status||e.code||'',e.stack?.split('\n').find(l=>l.includes('at run ('))?.split(':').slice(-2).join(':'));process.exitCode=1;}
  }
}
run().catch(e=>{console.error(e.name,e.status||e.code||'');process.exitCode=1;});
