const test=require('node:test');
const assert=require('node:assert/strict');
const {infer}=require('../public/device');
test('on-device advice only sees allowed clues and can only propose a slot',async()=>{
  let prompt,closed=false;
  const model={availability:async()=>'available',create:async()=>({
    prompt:async p=>{prompt=p;return 'evening';},destroy(){closed=true;}
  })};
  assert.equal(await infer('Soumya returning after daycare',{},model),'evening');
  assert.ok(closed && !prompt.includes('Soumya'));
  assert.equal(await infer('after daycare',{}, {...model,create:async()=>({prompt:async()=>'confirm',destroy(){}})}),undefined);
});
test('no inference for addresses, negations, STOP or unavailable models',async()=>{
  let calls=0;
  const model={availability:async()=>{calls++;return 'downloadable'}};
  for(const text of ['STOP after work','not after work','after work 110001','address after work']){
    assert.equal(await infer(text,{},model),undefined);
  }
  await infer('after daycare',{address_field:'landmark'},model);
  assert.equal(calls,0);
  await infer('after daycare',{},model);
  assert.equal(calls,1);
});
