const test=require('node:test');
const assert=require('node:assert/strict');
const {question,validQuestion}=require('../src/local-model');
const conversation={language:'en',ndr:{reason_code:'ADDRESS_ISSUE',customer:{name:'Ravi',phone:'9988776655'}}};
test('Ollama gets only a bounded task and language, with immutable delivery summary',async()=>{
  const reply=await question('Ravi, Lake Road 9988776655',conversation,{type:'propose',action:'reattempt',summary:'Saturday morning'},async(url,opts)=>{
    assert.equal(url,'http://127.0.0.1:11434/api/generate');
    assert.doesNotMatch(opts.body,/Ravi|Lake Road|9988776655|Saturday/);
    return Response.json({model:'test',response:'Does this delivery window work for you?'});
  });
  assert.match(reply.text,/Saturday morning$/);
});
test('local model never handles writes, STOP, payment or addresses',async()=>{
  let called=false;
  for (const type of ['confirm','stop','ask_address','abuse','no_promise','handoff']) {
    assert.equal(await question('hello',conversation,{type},()=>{called=true;}),null);
  }
  assert.equal(called,false);
  assert.equal(validQuestion('Can I offer a discount on delivery?','en','help'),false);
  assert.equal(validQuestion('Your delivery is booked?','en','help'),false);
  assert.equal(await question('hey',conversation,{type:'redirect'},async()=>{throw Error()}),null);
});
