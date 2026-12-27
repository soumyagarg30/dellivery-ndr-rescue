const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const dir = fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'ndr-'));
const mock = http.createServer((req,res)=>{
  assert.equal(req.headers.authorization,'Bearer mock-token');
  res.setHeader('Content-Type','application/json');
  if (req.url === '/v1/ndr?awb=TEST') return res.end(JSON.stringify({items:[{awb:'TEST',reason_code:'ADDRESS_ISSUE'}]}));
  assert.equal(req.url,'/v1/shipments/TEST/opt-out');
  assert.ok(req.headers['idempotency-key']);
  writes++;
  res.end('{}');
});
let writes=0, child;
async function start(enabled) {
  child=spawn(process.execPath,['src/server.js'],{env:{...process.env,HOST:'127.0.0.1',PORT:'3197',NODE_ENV:'production',OPS_PASSWORD:'local-test',TMS_API_KEY:'',WEBHOOK_SECRET:'',DATA_DIR:dir,EVAL_ENABLED:String(enabled),TMS_BASE_URL:'http://127.0.0.1:'+mock.address().port},stdio:['ignore','pipe','inherit']});
  await once(child.stdout,'data');
}
async function call(path,body,status=200,ops=false) {
  const r=await fetch('http://127.0.0.1:3197'+path,{headers:ops?{'x-ops-password':'local-test'}:{},method:body?'POST':'GET',body:JSON.stringify(body)});
  assert.equal(r.status,status,path);
  return r.headers.get('content-type').includes('json')?r.json():r.text();
}
async function run(){
  mock.listen(0,'127.0.0.1');
  await once(mock,'listening');
  await start(true);
  assert.ok((await call('/health')).ok);
  await call('/');
  await call('/api/ndr',undefined,401);
  await call('/api/webhooks/tms',{},404);
  const inbox=await call('/api/ndr',undefined,200,true);
  assert.equal(inbox.source,'demo');
  const startPath='/api/ndr/'+inbox.events[0].awb+'/start';
  const {conversation_id:id}=await call(startPath,{},200,true);
  await call('/chat.html?id='+id);
  const chat='/api/chat/'+id;
  assert.ok((await call(chat)).conversation.messages.length);
  await call('/api/conversations/'+id+'/takeover',{},200,true);
  assert.deepEqual((await call(chat+'/messages',{text:'STOP'})).messages,[]);
  await call('/api/conversations/'+id+'/reply',{text:'hello'},409,true);
  async function demo(index) {
    const result=await call('/api/ndr/'+inbox.events[index].awb+'/start',{},200,true);
    return '/api/chat/'+result.conversation_id;
  }
  const slot=await demo(4);
  await call(slot+'/messages',{text:'tomorrow morning'});
  await call(slot+'/messages',{text:'tomorrow morning or evening?'});
  assert.equal((await call(slot)).conversation.pending,false);
  await call(slot+'/messages',{text:'yes'});
  assert.equal((await call(slot)).conversation.outcome,null);
  await call(slot+'/messages',{text:'do not return'});
  assert.equal((await call(slot)).conversation.pending,false);
  await call(slot+'/messages',{text:'tomorrow'});
  await call(slot+'/messages',{text:'returning after daycare',slot_hint:'evening'});
  const suggestion=(await call(slot)).conversation;
  assert.equal(suggestion.last_model,'On-device suggestion');
  assert.match(suggestion.messages.at(-1).text,/evening/i);
  assert.equal(suggestion.outcome,null);
  await call(slot+'/messages',{text:'tomorrow morning'});
  assert.equal((await call(slot)).conversation.pending,true);
  await call(slot+'/messages',{text:'change'});
  await call(slot+'/messages',{text:'yes'});
  assert.equal((await call(slot)).conversation.status,'active');
  await call(slot+'/messages',{text:'tomorrow evening'});
  await call(slot+'/messages',{text:'yes'});
  assert.equal((await call(slot)).conversation.status,'resolved');
  const desk=await demo(2);
  await call(desk+'/messages',{text:'agent'});
  assert.equal((await call(desk)).conversation.human,true);
  await call(desk.replace('/chat/','/conversations/')+'/reply',{text:'Here to help'},200,true);
  assert.equal((await call(desk)).conversation.messages.at(-1).text,'Here to help');
  const path='/api/eval/conversations';
  const ev=await call(path,{awb:'TEST',tms_api_key:'mock-token'});
  assert.ok(ev.messages[0].text);
  const messages=path+'/'+ev.conversation_id+'/messages';
  await call(messages,{text:'STOP'});
  await call(messages,{text:'STOP'});
  assert.equal(writes,1);
  child.kill();
  await once(child,'exit');
  const state=dir+'/state.json';
  assert.equal(fs.statSync(state).mode & 0o777,0o600);
  assert.ok(!fs.readFileSync(state,'utf8').includes('mock-token'));
  await start(false);
  await call(path,{},404);
  await call(startPath,{},409,true);
  console.log('HTTP smoke passed including restart, auth, demo, STOP and eval');
}
run().finally(()=>{child?.kill();mock.close();fs.rmSync(dir,{recursive:true,force:true})});
