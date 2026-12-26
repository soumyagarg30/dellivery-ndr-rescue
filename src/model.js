// Only approved vocabulary crosses this boundary. Never send arbitrary chat,
// stored transcript, shipment identifiers, addresses or customer fields.
const vocabulary = new Set(('hello hi hey help please need want speak call person human agent representative support executive someone ' +
  'change shift reschedule deliver delivery later another day date time available away out home work office after before lunch dinner breakfast noon tonight night early late tomorrow today next week weekend come send ' +
  'cash money online pay card link digital payment upi cod no not dont cannot ' +
  'bhai ghar pe hu mein se kisi baat karni hai insaan banda madad chahiye kal aaj raat din baad bhejo ' +
  'मदद बात इंसान चाहिए दिन आज कल रात भुगतान समय மாற்றம் உதவி பேச வேண்டும் நேரம் இன்று நாளை இரவு').split(' '));
const intents = ['schedule','payment','handoff','greeting','unknown'];
function safeInput(text,conversation) {
  const words = text.normalize('NFC').toLowerCase().match(/[\p{L}\p{M}]+/gu) || [];
  return {
    words:words.filter(word=>vocabulary.has(word)).slice(0,40),
    language:['en','hi','ta','hinglish'].includes(conversation.language) ? conversation.language : 'en',
    awaiting:conversation.slotDraft ? 'slot' : 'intent',
    cod:conversation.ndr.reason_code === 'COD_NOT_READY'
  };
}
async function infer(text, conversation, key = process.env.OPENAI_API_KEY, request = fetch) {
  if (!key || conversation.addressDraft || conversation.pendingAction || /\d/.test(text)) return null;
  const input = safeInput(text,conversation);
  if (!input.words.length) return null;
  try {
    const response = await request('https://api.openai.com/v1/responses',{
      method:'POST',signal:AbortSignal.timeout(4500),
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
      body:JSON.stringify({model:process.env.OPENAI_MODEL || 'gpt-4.1-mini',store:false,
        instructions:'Classify delivery support keywords. Words may be omitted for privacy. Use handoff only for explicit requests for staff. Payment requires interest in paying online. Use unknown when uncertain.',
        input:JSON.stringify(input),
        text:{format:{type:'json_schema',name:'delivery_intent',strict:true,schema:{
          type:'object',properties:{intent:{type:'string',enum:intents}},required:['intent'],additionalProperties:false
        }}}
      })
    });
    if (!response.ok) return null;
    const data = await response.json();
    const result = data.output.flatMap(item=>item.content || []).find(c=>c.type==='output_text');
    const {intent} = JSON.parse(result.text);
    if (!intents.includes(intent)) return null;
    return {intent,inputTokens:Number(data.usage?.input_tokens || 0),outputTokens:Number(data.usage?.output_tokens || 0)};
  } catch { return null; }
}
module.exports = {infer,safeInput};
