const test = require('node:test');
const assert = require('node:assert/strict');
const {infer} = require('../src/model');
const c = {language:'en',ndr:{awb:'PRIVATE',customer:{name:'Ravi'},address:{line1:'Lake Rd'}}};
test('model receives vocabulary only and cannot approve a write', async ()=>{
  let calls = 0;
  const request = async (_,options)=>{
    calls++;
    const body = JSON.parse(options.body);
    assert.equal(body.store,false);
    assert.deepEqual(JSON.parse(body.input).words,['speak','person']);
    assert.doesNotMatch(options.body,/Ravi|PRIVATE|Lake|Rohan/);
    return Response.json({output:[{content:[{type:'output_text',text:JSON.stringify({intent:calls===1?'handoff':'confirm'})}]}]});
  };
  assert.equal((await infer('Rohan, Lake Rd, speak person',c,'test',request)).intent,'handoff');
  assert.equal(await infer('speak person',c,'test',request),null);
  assert.equal(await infer('speak person 9988776655',c,'test',request),null);
  assert.equal(calls,2);
  assert.equal(await infer('speak person',c,'test',async()=>{throw Error()}),null);
});
