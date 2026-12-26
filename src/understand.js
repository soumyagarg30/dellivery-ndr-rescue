// Advisory only. Use fixed vocabulary and structured state, never send raw customer text.
const {safeInput}=require('./model');
const {predict}=require('./intent-index');
const {classify,dayOffset,slotFor}=require('./agent');
const intents=['schedule','address','payment','handoff','pause','unknown'];
const slots=['morning','afternoon','evening','unknown'];
const days=['today','tomorrow','day after tomorrow','unknown'];
const properties={intent:{type:'string',enum:intents},day:{type:'string',enum:days},slot:{type:'string',enum:slots}};
const schema={type:'object',properties,required:Object.keys(properties),additionalProperties:false};
const instructions='Interpret the latest multilingual delivery message using earlier context. Only words from a limited vocabulary survived redaction. Never treat an unavailable time as requested. A meal, commute or shift may imply a window. Use unknown for unstated fields. Payment means wants to pay online. Handoff means explicitly requesting a human. Pause means wants time to decide. Examples: time near sunrise means schedule morning, time around noon means schedule afternoon, returning from work means schedule evening. The latest words take precedence over history. No authorization is possible.';
function context(text,c) {
  const current=safeInput(text,c);
  return {...current,history:(c.messages||[]).filter(x=>x.role==='customer').slice(-3).map(x=>safeInput(x.text,c).words),
    proposed:['reattempt','address_update','prepaid','rto'].includes(c.pendingAction)?c.pendingAction:'none',
    hasDay:!!(c.slotDraft?.date||c.pendingPayload?.date),
    hasTime:!!(c.slotDraft?.slot||c.pendingPayload?.slot)};
}
async function inferStructured(text,c,config,request) {
  if ((!config.OLLAMA_MODEL && !config.OPENAI_API_KEY) || c.addressDraft || c.pendingAction==='address_update' || /\d/.test(text)) return null;
  const input=context(text,c);
  if (!input.words.length) return null;
  const ollama=!!config.OLLAMA_MODEL;
  const body=ollama?{model:config.OLLAMA_MODEL,format:schema,stream:false,keep_alive:'45s',
    prompt:instructions+'\n'+JSON.stringify(input),options:{temperature:0,num_ctx:2048,num_predict:70}}:
    {model:config.OPENAI_MODEL||'gpt-4.1-mini',instructions,store:false,input:JSON.stringify(input),
    text:{format:{type:'json_schema',name:'delivery',strict:true,schema}}};
  try {
    const res=await request(ollama?'http://127.0.0.1:11434/api/generate':'https://api.openai.com/v1/responses',{
      method:'POST',headers:{'Content-Type':'application/json',...(!ollama?{Authorization:'Bearer '+config.OPENAI_API_KEY}:{})},
      body:JSON.stringify(body),signal:AbortSignal.timeout(ollama?24000:7000)});
    if(!res.ok) return null;
    const data=await res.json();
    const raw=ollama?data.response:data.output.flatMap(item=>item.content||[]).find(x=>x.type==='output_text')?.text;
    const result=JSON.parse(raw);
    if(!intents.includes(result.intent)||!slots.includes(result.slot)||!days.includes(result.day)) return null;
    return {intent:result.intent,day:result.day,slot:result.slot,model:body.model,
      inputTokens:data.usage?.input_tokens||0,outputTokens:data.usage?.output_tokens||0};
  } catch {return null;}
}
async function interpret(text,c,config=process.env,request=fetch) {
  if (c.addressDraft || c.pendingAction==='address_update' || /\d/.test(text)) return null;
  const match=predict(text);
  if (!config.OLLAMA_MODEL && !config.OPENAI_API_KEY) return match;
  const generated=await inferStructured(text,c,config,request);
  if (!generated || generated.intent==='unknown') return match || generated;
  if (generated.intent==='schedule' && generated.slot==='unknown' && match?.intent==='schedule') return match;
  return generated;
}
function applySuggestion(result,text,c,original) {
  if(!result || !['redirect','ask_slot'].includes(original.type) || original.offTopic) return original;
  const words=safeInput(text,c).words.join(' ');
  const indexed=result.model==='local similarity';
  if(result.intent==='pause') return classify('let me check',c);
  if(result.intent==='handoff' && (indexed || /person|human|agent|someone|representative|executive|staff|operator|insaan|इंसान|உதவி/.test(words))) return classify('agent',c);
  if(result.intent==='payment' && /online|digital|upi|card|link/.test(words) && !/not|no |nahi/.test(words) && c.ndr.reason_code==='COD_NOT_READY') return classify('payment link',c);
  if(result.intent==='address' && (indexed || /address|location|street|pata|पता|முகவரி/.test(words))) return classify('address',c);
  if(result.intent!=='schedule' || /\b(?:no|not|never|nahi|cannot|unavailable|dont)\b|नहीं|முடியாது/.test(words)) return original;
  const explicit=dayOffset(text);
  const day=explicit!==null ? [...days.slice(0,3),'in 3 days'][explicit] :
    result.day!=='unknown' && /today|tomorrow|tonight|next day|aaj|kal|parso|இன்று|நாளை|आज|कल/.test(words)?result.day:'';
  const slot=slotFor(text) || (result.slot==='unknown'?'':result.slot);
  if(!day && !slot) return original.type==='ask_slot'?original:classify('reschedule',c);
  if (c.slotDraft?.date && !slot && explicit===null) return original;
  const proposed=classify([day,slot].filter(Boolean).join(' '),c);
  return ['ask_slot','propose'].includes(proposed.type)?proposed:original;
}
module.exports={interpret,applySuggestion,context};
