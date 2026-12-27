// Only the signed-in desk can initiate. Offer/answer SDP stays in memory.
const calls = new Map();
function eligible(c) {
  return c.reminder_sent && !c.voice_attempted && c.status === 'needs_ops' &&
    !c.human_takeover && !c.closed_by_agent && !c.outcome && !c.eval_mode &&
    c.key_source === 'server' && !c.messages.some(m => m.role === 'customer');
}
function finish(c, reason) {
  const call = calls.get(c.id);
  if (!call) return;
  clearTimeout(call.timer);
  calls.delete(c.id);
  call.record(c.awb,'voice.'+reason,{conversation_id:c.id});
}
function signal(c, desk, body, record, sandbox=false) {
  const call = calls.get(c.id);
  const invalid = {error:'Call unavailable'};
  if (body == null) return call ? {state:call.answer?'answered':'ringing',sdp:desk?call.answer:call.offer} : {state:'idle'};
  if (call && body.action==='end') {
    finish(c, !desk && !call.answer ? 'declined' : 'ended');
    return {state:'idle'};
  }
  const sdp=body.sdp;
  if (typeof sdp!=='string' || sdp.length>24000 || !sdp.startsWith('v=0') ||
      !/^m=audio /m.test(sdp) || /^m=(?!audio )/m.test(sdp)) return invalid;
  const test=body.test===true;
  const allowed=test ? sandbox && (c.key_source==='server' || (c.visitor && c.key_source==='demo')) && !c.closed_by_agent && !c.outcome && !c.eval_mode : eligible(c);
  if (desk && body.action==='offer' && !call && allowed) {
    if(!test)c.voice_attempted=true;
    calls.set(c.id,{offer:sdp,record,timer:setTimeout(()=>finish(c,'missed'),45000).unref()});
    record(c.awb,test?'voice.test_started':'voice.ringing',{conversation_id:c.id});
    return {state:'ringing'};
  }
  if (!desk && body.action==='answer' && call && !call.answer) {
    clearTimeout(call.timer);
    call.answer=sdp;
    call.timer=setTimeout(()=>finish(c,'ended'),600000).unref();
    record(c.awb,'voice.answered',{conversation_id:c.id});
    return {state:'answered'};
  }
  return invalid;
}
module.exports={active:id=>calls.has(id),eligible,signal,finish,ringing:id=>calls.has(id) && !calls.get(id).answer};
