const assert=require('node:assert/strict');
const host=process.argv[2] || 'https://dellivery-ndr-rescue-h81r.onrender.com';
async function api(path,body,expected=200) {
  const response=await fetch(host+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(90000)});
  assert.equal(response.status,expected,path);
  return response.json();
}
async function run(){
  assert.ok((await api('/health')).ok);
  await api('/api/ndr',undefined,401);
  await api('/api/conversations',undefined,401);
  await api('/api/eval/conversations',{},400);
  await api('/api/eval/conversations/probe/messages',{text:'hello'},404);
  const {conversation_id:id}=await api('/api/demo/chat',{});
  const path='/api/chat/'+id;
  const send=text=>api(path+'/messages',{text});
  await send('I never ordered this, let me check with my brother');
  assert.equal((await api(path)).conversation.pending,false);
  await send('Flat 23 Lake Road');
  await send('police chowki');
  const recall=await send('I already told you the landmark');
  assert.match(recall.messages[0].text,/police chowki/);
  await send('560001');
  await send('change');
  await send('pin code');
  await send('560002');
  const proposed=(await api(path)).conversation;
  assert.equal(proposed.pending,true);
  assert.equal(proposed.outcome,null);
  await send('yes');
  const done=(await api(path)).conversation;
  assert.equal(done.outcome,'address_update');
  assert.match(done.summary,/560002/);
  assert.match(done.summary,/police chowki/);
  const contextPath='/api/chat/'+(await api('/api/demo/chat',{})).conversation_id;
  await api(contextPath+'/messages',{text:'tomorrow'});
  await api(contextPath+'/messages',{text:'once my shift ends around sunset'});
  const followup=(await api(contextPath)).conversation;
  assert.equal(followup.pending,true);
  assert.match(followup.messages.at(-1).text,/evening/);
  console.log('Verified context-dependent evening proposal.');
  console.log('Verified health, ops protection, eval validation, hesitation, recall, address edit and simulated confirmation');
}
run().catch(error=>{console.error(error.message);process.exitCode=1;});
