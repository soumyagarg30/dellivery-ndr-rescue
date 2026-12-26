const assert=require('node:assert/strict');
const base='http://127.0.0.1:3196/api/';
async function api(path,body) {
  const res=await fetch(base+path,{method:body?'POST':'GET',body:JSON.stringify(body)});
  assert.ok(res.ok);
  return res.json();
}
async function run() {
  const {conversation_id:id}=await api('demo/chat',{});
  const path='chat/'+id;
  for(const text of ['I am at work and can’t come home','tomorrow','evening','actually morning','yes please']) {
    const reply=await api(path+'/messages',{text});
    const {conversation:c}=await api(path);
    console.log(text,'→',c.last_model || 'rules',reply.messages[0]?.text);
  }
  const {conversation,timeline}=await api('conversations/detail?id='+id);
  assert.equal(conversation.outcome,'reattempt');
  assert.ok(timeline.some(e=>e.type==='model.question'));
  assert.equal(timeline.filter(e=>e.type==='tms.reattempt').length,1);
  console.log('Model-assisted chat and one simulated write verified.');
}
run();
