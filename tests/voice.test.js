const test=require('node:test');
const assert=require('node:assert/strict');
const voice=require('../src/voice');
const {classify}=require('../src/agent');
const chat=()=>({id:'test',key_source:'server',status:'needs_ops',reminder_sent:true,messages:[]});
const offer={action:'offer',sdp:'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n'};
test('voice is limited to one unanswered reminder and does not persist signalling',()=>{
  const c=chat(),log=[];
  const send=(desk,body)=>voice.signal(c,desk,body,(_,event)=>log.push(event));
  assert.ok(send(false,offer).error);
  assert.equal(send(true,offer).state,'ringing');
  assert.ok(send(true,offer).error);
  assert.equal(send(false,null).sdp,offer.sdp);
  assert.equal(send(false,{...offer,action:'answer'}).state,'answered');
  assert.equal(send(true,null).sdp,offer.sdp);
  voice.finish(c,'ended');
  assert.ok(send(true,offer).error);
  assert.equal(send(false,null).state,'idle');
  assert.deepEqual(log,['voice.ringing','voice.answered','voice.ended']);
  assert.ok(!JSON.stringify(c).includes('audio'));
});
test('no voice outreach before reminder, after reply, on eval, demo, closed or takeover',()=>{
  for(const edit of [{reminder_sent:false},{messages:[{role:'customer'}]},{eval_mode:true},
    {key_source:'demo'},{closed_by_agent:true},{human_takeover:true},{outcome:'opt_out'}])
    assert.equal(voice.eligible({...chat(),...edit}),false);
});
test('postal codes in Hindi and Tamil digits retain reply language',()=>{
  for(const [pin,lang] of [['११० ००१','hi'],['௧௧௦௦௦௧','ta']]){
    const c={ndr:{reason_code:'ADDRESS_ISSUE'},language:lang,addressDraft:{line1:'12 MG Road',landmark:'School'}};
    const result=classify(pin,c);
    assert.equal(result.payload.pincode,'110001');
    assert.equal(result.language,lang);
  }
});
