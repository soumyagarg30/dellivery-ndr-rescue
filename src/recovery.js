// A recovery file is untrusted until authenticated for this server's tenant.
const crypto=require('node:crypto');
const zlib=require('node:zlib');
function key(env) {
  if(!env.OPS_PASSWORD || !env.TMS_API_KEY) throw Error('Recovery unavailable');
  return crypto.hkdfSync('sha256',env.OPS_PASSWORD,env.TMS_API_KEY,'relay-desk-v1',32);
}
function seal(data,env=process.env) {
  const iv=crypto.randomBytes(12);
  const cipher=crypto.createCipheriv('aes-256-gcm',key(env),iv);
  const packed=zlib.deflateRawSync(JSON.stringify(data));
  const bytes=Buffer.concat([iv,cipher.update(packed),cipher.final(),cipher.getAuthTag()]);
  return bytes.toString('base64url');
}
function open(text,env=process.env) {
  const bytes=Buffer.from(text,'base64url');
  const decipher=crypto.createDecipheriv('aes-256-gcm',key(env),bytes.subarray(0,12));
  decipher.setAuthTag(bytes.subarray(-16));
  const packed=Buffer.concat([decipher.update(bytes.subarray(12,-16)),decipher.final()]);
  return JSON.parse(zlib.inflateRawSync(packed,{maxOutputLength:16*1024*1024}));
}
function snapshot(chats,state) {
  const rows=[];
  for(const c of chats) {
    if(c.key_source!=='server'||c.eval_mode)continue;
    if(!c.reminder_sent&&!c.voice_attempted&&!c.outcome&&!c.human_takeover&&c.messages.length<=1)continue;
    const {awb}=c;
    rows.push({awb,event:c.ndr.ndr_id,reminded:c.reminder_sent,called:c.voice_attempted,
      messages:c.messages.slice(1),outcome:c.outcome,closed:c.closed_by_agent,
      language:c.language,summary:c.pendingSummary,resolved:c.resolved_at,
      history:(state.timelines[awb]||[]).filter(x=>!['message.agent','message.customer','message.human','ndr.received','conversation.started'].includes(x.type))});
  }
  const ids=new Set(chats.filter(c=>c.key_source==='server').map(c=>c.id));
  const optOuts=Object.fromEntries(Object.entries(state.optOuts).filter(([,v])=>ids.has(v.conversation_id)||v.recovered));
  return {rows,optOuts,at:Date.now()};
}
function restore(data,chats,state,clearReminder,suppressed) {
  let restored=0;
  const index=new Map(chats.filter(c=>c.key_source==='server').map(c=>[c.awb,c]));
  for(const [k,v] of Object.entries(data.optOuts))state.optOuts[k] ||= {...v,recovered:true};
  for(const c of index.values())if(suppressed(c.ndr)){
    clearReminder(c);
    c.closed_by_agent=true;
    c.status='resolved';
    c.outcome ||= 'opt_out';
  }
  for(const row of data.rows) {
    const c=index.get(row.awb);
    if(!c || c.ndr.ndr_id!==row.event || c.messages.length!==1 || c.status!=='active' ||
       c.human_takeover || c.outcome || c.closed_by_agent || suppressed(c.ndr))continue;
    clearReminder(c);
    c.messages.push(...row.messages);
    c.reminder_sent=!!row.reminded;
    c.voice_attempted=!!row.called;
    c.language=row.language;
    // Never replay a write, reactivate a proposal or infer consent from history.
    c.status='needs_ops';
    c.human_takeover=true;
    if(row.closed)c.closed_by_agent=true;
    if(row.outcome){
      c.outcome=row.outcome;
      c.pendingSummary=row.summary;
      c.status='resolved';
      c.resolved_at=row.resolved;
    }
    const timeline=state.timelines[c.awb] ||= [];
    for(const m of row.messages)timeline.push({type:'message.'+m.role,at:m.at,text:m.text});
    timeline.push(...row.history,{type:'recovery.review',at:new Date().toISOString()});
    timeline.sort((a,b)=>a.at.localeCompare(b.at));
    restored++;
  }
  return restored;
}
module.exports={seal,open,snapshot,restore};
