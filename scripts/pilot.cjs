const http = require('node:http');
const assert = require('node:assert/strict');
const {once} = require('node:events');
const {spawn} = require('node:child_process');
const fs = require('node:fs');
const {setTimeout:wait} = require('node:timers/promises');
const dir = fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'pilot-'));
const event = (awb,phone) => ({awb,customer:{phone,preferred_language:'en'},reason_code:'CUSTOMER_NOT_REACHABLE'});
const writes = new Map();
let attempts = 0;
const mock = http.createServer((req,res)=>{
  assert.equal(req.headers.authorization,'Bearer fixture');
  const url = new URL(req.url,'http://localhost');
  if (url.pathname === '/v1/ndr') {
    const first = url.searchParams.get('page') === '1';
    return res.end(JSON.stringify({items:first?[event('A')]:[event('B','911234567890')],next_page:first?2:null}));
  }
  const key = req.headers['idempotency-key'];
  assert.ok(key);
  if (!writes.has(key)) writes.set(key,url.pathname);
  if (url.pathname.endsWith('/reattempt') && ++attempts === 1) return req.socket.destroy();
  res.end('{}');
});
async function api(path,body) {
  const r = await fetch('http://127.0.0.1:3292/api/'+path,{method:body?'POST':'GET',
    headers:{'x-webhook-secret':'test','x-ops-password':'test'},body:JSON.stringify(body)});
  assert.ok(r.ok,path);
  return r.json();
}
async function run(){
  mock.listen(0,'127.0.0.1');
  await once(mock,'listening');
  const app = spawn(process.execPath,['src/server.js'],{env:{...process.env,PORT:'3292',HOST:'127.0.0.1',DATA_DIR:dir,
    NODE_ENV:'production',TMS_API_KEY:'fixture',TMS_BASE_URL:'http://127.0.0.1:'+mock.address().port,
    AUTO_INGEST:'true',PUBLIC_DEMO:'true',WEBHOOK_SECRET:'test',OPS_PASSWORD:'test',OPENAI_API_KEY:''},stdio:['ignore','pipe','inherit']});
  try {
    await once(app.stdout,'data');
    for (let n=0;n<80 && !(await api('ndr')).feed.last_success;n++) await wait(100);
    assert.equal((await api('ndr')).events.length,2);
    const health=await fetch('http://127.0.0.1:3292/health').then(r=>r.json());
    assert.equal(health.intake,'ready');
    const base='http://127.0.0.1:3292';
    assert.match(await (await fetch(base)).text(),/data-visitor="true"/);
    assert.doesNotMatch(await (await fetch(base+'/ops')).text(),/data-visitor="true"/);
    const visit=async()=> (await (await fetch(base+'/api/demo/desk',{method:'POST',headers:{'x-demo-start':'1'}})).json()).token;
    const guest=async(token,url,method='GET',status=200)=>{
      const response=await fetch(base+'/api/'+url,{method,headers:{'x-demo-desk':token}});
      assert.equal(response.status,status,url);
      return response.json();
    };
    const one=await visit(),two=await visit();
    const samples=(await guest(one,'conversations')).conversations;
    assert.equal(samples.length,5);
    assert.ok(samples.every(c=>c.key_source==='demo'));
    assert.equal((await guest(one,'ndr')).source,'visitor');
    const sample=samples[0].id;
    const managed=(await api('conversations')).conversations[0].id;
    for(const [token,other] of [[two,sample],[one,managed]]){
      await guest(token,'conversations/detail?id='+other,'GET',403);
      await guest(token,'conversations/'+other+'/takeover','POST',403);
      await guest(token,'conversations/'+other+'/voice','POST',403);
      await guest(token,'desk-backup','GET',403);
    }
    await guest(one,'conversations/'+sample+'/takeover','POST');
    await guest(one,'conversations/'+sample+'/resume','POST');
    await api('chat/'+sample+'/messages',{text:'tomorrow morning'});
    await api('chat/'+sample+'/messages',{text:'yes'});
    assert.equal((await guest(one,'metrics')).resolved,1);
    assert.equal((await guest(two,'metrics')).resolved,0);
    assert.equal((await api('metrics')).resolved,0);
    assert.equal(writes.size,0);
    await api('chat/'+samples[1].id+'/messages',{voice:true,text:'Bhaiya kal shaam ko delivery kar dena'});
    const spoken=(await api('chat/'+samples[1].id)).conversation;
    assert.equal(spoken.human,false);
    assert.equal(spoken.language,'hinglish');
    assert.equal(spoken.pending,true);
    assert.match(spoken.messages.at(-1).text,/evening/i);
    const demo = await fetch('http://127.0.0.1:3292/api/demo/chat',{method:'POST'});
    assert.equal(demo.status,200);
    const path='chat/'+(await demo.json()).conversation_id;
    assert.equal((await api(path)).conversation.demo,true);
    await api(path+'/messages',{text:'tomorrow morning'});
    await api(path+'/messages',{text:'yes'});
    assert.equal((await api(path)).conversation.outcome,'reattempt');
    assert.equal(writes.size,0);
    assert.equal((await api('ndr')).events.length,2);
    for(let n=0;n<2;n++) await api('webhooks/tms',event('C','1234567890'));
    const {conversations} = await api('conversations');
    assert.equal(conversations.length,3);
    const id = awb => conversations.find(c=>c.awb===awb).id;
    const send = (awb,text) => api('chat/'+id(awb)+'/messages',{text});
    const info=(await api('conversations/detail?id='+id('A'))).conversation;
    assert.ok(info.reminder_due>Date.now());
    assert.equal(info.can_test_call,false);
    await api('conversations/'+id('A')+'/takeover',{});
    await send('A','tomorrow morning');
    await api('conversations/'+id('A')+'/resume',{});
    assert.equal((await api('chat/'+id('A'))).conversation.pending,true);
    assert.equal(writes.size,0);
    await api('chat/'+id('A')+'/messages',{text:'yes',voice:true});
    assert.equal(writes.size,0);
    assert.equal((await api('chat/'+id('A'))).conversation.pending,true);
    await Promise.all([send('A','yes'),send('A','yes')]);
    assert.equal(attempts,2);
    assert.deepEqual([...writes.values()],['/v1/shipments/A/reattempt']);
    assert.equal((await api('chat/'+id('A'))).conversation.status,'resolved');
    await send('B','STOP');
    assert.equal((await api('chat/'+id('C'))).conversation.closed_by_agent,true);
    await api('webhooks/tms',event('D','1234567890'));
    assert.equal((await api('conversations')).conversations.length,3);
    const backup=await api('desk-backup');
    assert.ok(backup.backup);
    assert.equal((await api('desk-backup',backup)).restored,0);
    assert.equal((await fetch('http://127.0.0.1:3292/api/desk-backup')).status,401);
    console.log('Passed automatic ingestion, duplicate webhook, lost acknowledgement, simultaneous confirmation and contact suppression');
  } finally {
    app.kill();
    mock.close();
    fs.rmSync(dir,{recursive:true,force:true});
  }
}
run();
