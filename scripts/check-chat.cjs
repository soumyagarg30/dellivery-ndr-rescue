const assert=require('node:assert/strict');
const base='http://127.0.0.1:3196/api/';
async function api(path,body) {
  const res=await fetch(base+path,{method:body?'POST':'GET',body:JSON.stringify(body)});
  assert.ok(res.ok);
  return res.json();
}
async function run() {
  const {shipments}=await api('demo/chat',{});
  const selected=shipments.find(s=>!s.started && s.language==='en' && s.reason==='CUSTOMER_NOT_REACHABLE');
  assert.ok(selected,'Select an unused local pilot store with an open English missed delivery');
  const id=selected.id;
  const path='chat/'+id;
  for(const text of ['I am at work and can’t come home','tomorrow','evening','actually morning','yes please']) {
    const reply=await api(path+'/messages',{text});
    const {conversation:c}=await api(path);
    console.log(text,'→',c.last_model || 'rules',reply.messages[0]?.text);
  }
  const {conversation,timeline}=await api('conversations/detail?id='+id);
  assert.equal(conversation.awb,selected.awb);
  assert.equal(conversation.outcome,'reattempt');
  assert.ok(timeline.some(e=>e.type==='model.question'));
  assert.equal(timeline.filter(e=>e.type==='tms.reattempt').length,1);
  console.log('Model-assisted chat and one simulated write verified.');
}
run();
