const test=require('node:test');
const assert=require('node:assert/strict');
const {classify}=require('../src/agent');
const {interpret,applySuggestion}=require('../src/understand');
function chat(){
  const c={language:'en',ndr:{reason_code:'COD_NOT_READY',address:{city:'Delhi'}},messages:[]};
  function send(text){
    const d=classify(text,c);
    c.pendingAction=d.type==='propose'?d.action:null;
    c.pendingPayload=d.type==='propose'?d.payload:null;
    c.pendingSummary=d.type==='propose'?d.summary:null;
    return d;
  }
  return {c,send};
}
test('change one address field, recall the landmark, and confirm only the corrected version',()=>{
  const {send}=chat();
  send('Flat 12, Lake Road');
  send('police chowki');
  assert.match(send('I already told you the landmark').prompt,/police chowki/);
  send('110001');
  assert.equal(send('change').type,'clarify');
  send('PIN code');
  const revised=send('110002');
  assert.equal(revised.payload.landmark,'police chowki');
  assert.equal(send('yes').payload.pincode,'110002');
});
test('uncertainty cannot authorize a return and a topic switch invalidates the slot',()=>{
  const {send}=chat();
  assert.equal(send("I never ordered this, let me ask my brother").type,'clarify');
  assert.notEqual(send('yes').type,'confirm');
  const first=send('tomorrow at 6 pm');
  assert.equal(first.payload.slot,'evening');
  send('change');
  assert.equal(send('morning').payload.date,first.payload.date);
  assert.equal(send('pay online instead').action,'prepaid');
  assert.equal(send('yes').action,'prepaid');
});
test('structured inference uses safe conversational context and refuses confirmation outputs',async()=>{
  const {c,send}=chat();
  send('tomorrow');
  c.messages=[{role:'customer',text:'Ravi tomorrow 1234567890, 12 Lake Road'}];
  const decision=send('once my shift ends');
  const req=async(url,opts)=>{
    const body=JSON.parse(opts.body);
    assert.doesNotMatch(body.prompt,/Ravi|1234567890|Lake Road/);
    assert.match(body.prompt,/"hasDay":true/);
    return Response.json({response:JSON.stringify({intent:'schedule',slot:'evening',day:'unknown'})});
  };
  const result=await interpret('once my shift ends',c,{OLLAMA_MODEL:'test'},req);
  const proposed=applySuggestion(result,'once my shift ends',c,decision);
  assert.equal(proposed.type,'propose');
  assert.equal(proposed.payload.slot,'evening');
  const invalid=await interpret('confirm delivery',c,{OLLAMA_MODEL:'test'},async()=>Response.json({response:'{"intent":"confirm","slot":"morning","day":"today"}'}));
  assert.equal(invalid,null);
  assert.equal(applySuggestion(result,'STOP',c,send('STOP')).type,'stop');
});
test('no-key classifier resolves indirect availability, abstains on conflicts, and cannot write',async()=>{
  const {c,send}=chat();
  send('tomorrow');
  for (const [text,slot] of [['once my shift ends around sunset','evening'],['just before my commute after breakfast','morning']]){
    const original=classify(text,c);
    const result=await interpret(text,c,{});
    assert.equal(result.slot,slot);
    const next=applySuggestion(result,text,c,original);
    assert.equal(next.type,'propose');
    assert.equal(next.payload.slot,slot);
    c.slotDraft={date:next.payload.date};
  }
  assert.equal(await interpret('not after breakfast',c,{}),null);
  assert.equal(await interpret('after breakfast or before dinner',c,{}),null);
  assert.equal((await interpret('could someone from your team talk to me',c,{})).intent,'handoff');
});
