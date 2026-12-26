// Use only a new disposable tenant. Never log response bodies or credentials.
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const fs=require('node:fs');
const {TmsClient}=require('../src/tms');
const baseUrl='https://d2fx6o52qv8n2b.cloudfront.net';
const dir=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'official-'));
let app;
async function run(){
  const response=await fetch(baseUrl+'/v1/sandbox/tenants',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'relay-'+crypto.randomUUID().slice(0,8)}),signal:AbortSignal.timeout(20000)});
  console.log('Tenant creation HTTP',response.status);
  if(!response.ok) throw Error();
  const data=await response.json();
  const key=data.api_key || data.key || data.data?.api_key;
  const tms=new TmsClient(key,{baseUrl});
  const rows=await tms.listNdr({maxPages:2});
  assert.equal(new Set(rows.map(r=>r.awb)).size,100);
  const {awb}=rows.find(r=>r.reason_code==='CUSTOMER_NOT_REACHABLE');
  console.log('Verified two pages of shipments');
  app=spawn(process.execPath,['src/server.js'],{env:{PORT:'3287',HOST:'127.0.0.1',EVAL_ENABLED:'true',DATA_DIR:dir,TMS_BASE_URL:baseUrl},stdio:['ignore','pipe','ignore']});
  await once(app.stdout,'data');
  async function call(path,body){
    const r=await fetch('http://127.0.0.1:3287/api/eval/conversations'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    assert.ok(r.ok);return r.json();
  }
  const {conversation_id:id}=await call('',{awb,tms_api_key:key});
  const path='/'+id+'/messages';
  await call(path,{text:'tomorrow evening'});
  await call(path,{text:'yes'});
  await call(path,{text:'yes'});
  const state=JSON.parse(fs.readFileSync(dir+'/state.json','utf8'));
  assert.equal(state.conversations[id].outcome,'reattempt');
  const shipment=await tms.getShipment(awb);
  const timeline=shipment.timeline || shipment.data?.timeline || [];
  const changes=timeline.filter(e=>/reattempt|re_attempt|reschedul/i.test(JSON.stringify(e)));
  assert.equal(changes.length,1);
  console.log('Official shipment timeline verified exactly one reattempt.');
}
run().catch(e=>{console.error('Verification incomplete',e.name,e.status||'');process.exitCode=1;})
.finally(()=>{app?.kill();fs.rmSync(dir,{recursive:true,force:true});});
