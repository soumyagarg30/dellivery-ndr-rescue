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
test('an immediate test call needs desk access and a sandbox, and preserves the follow-up',()=>{
  const c={...chat(),status:'active',reminder_sent:false};
  const request={...offer,test:true};
  const send=(desk,sandbox)=>voice.signal(c,desk,request,()=>{},sandbox);
  assert.ok(send(true,false).error);
  assert.ok(send(false,true).error);
  assert.equal(send(true,true).state,'ringing');
  assert.equal(!!c.voice_attempted,false);
  voice.finish(c,'ended');
  c.outcome='opt_out';
  assert.ok(send(true,true).error);
});
test('notes are restricted to the owning chat and can be purged on STOP',()=>{
  const clips=require('../src/clips');
  const c=chat();
  const data=Buffer.concat([Buffer.from('1a45dfa3','hex'),Buffer.alloc(60)]).toString('base64');
  assert.equal(clips.put(c,{type:'text/html',data}),undefined);
  const id=clips.put(c,{type:'audio/webm',data});
  assert.ok(clips.get(c.id,id));
  assert.equal(clips.get('other',id),null);
  clips.purge(c.id);
  assert.equal(clips.get(c.id,id),null);
});
