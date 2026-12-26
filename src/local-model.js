const {safeInput}=require('./model');
const model=process.env.OLLAMA_MODEL;
const languages={en:'English',hi:'Hindi in Devanagari',ta:'Tamil in Tamil script',hinglish:'conversational Hindi in Latin script'};
const tasks={
  day:'Ask which day they prefer for another delivery attempt.',
  time:'Ask whether they prefer morning, afternoon or evening. Mention all three options.',
  schedule:'Ask what day and time would work for a new delivery attempt.',
  help:'Ask whether they want a new delivery time or an address correction.',
  confirm:'Ask whether the new delivery window shown below is correct. Do not repeat the date or time.',
  away:'They are unavailable. Ask when someone will be home for delivery instead.'
};
function taskFor(decision,conversation,input) {
  if(decision.type==='propose' && decision.action==='reattempt') return 'confirm';
  if(decision.type==='ask_slot' && conversation.slotDraft?.date) return 'time';
  if(decision.type==='ask_slot' && conversation.slotDraft?.slot) return 'day';
  if(['ask_slot','redirect','greeting','revise'].includes(decision.type)) {
    if(input.words.some(w=>['away','work','office','nahi','unavailable','out'].includes(w))) return 'away';
    if(decision.type==='ask_slot' || input.words.some(w=>['reschedule','later','shift'].includes(w))) return 'schedule';
    return 'help';
  }
}
function validQuestion(q,language,task) {
  if(typeof q!=='string' || q.length<10 || q.length>175 || !/^[^?!\n.]+\?$/.test(q)) return false;
  if (/[\d₹$@<>:/]|refund|discount|free|charge|money|pay|guarantee|promise|booked|confirmed|scheduled|link|otp|pin code|phone|cash|muft|paise|paisa|pakka|पैसे|मुफ्त|रिफंड|छूट|गारंटी|பணம்|தள்ளுபடி|இலவச/i.test(q)) return false;
  if(language==='hi') return /[\u0900-\u097f]/.test(q);
  if(language==='ta') return /[\u0b80-\u0bff]/.test(q);
  if(/[^\x20-\x7e’–]/.test(q)) return false;
  if(language==='hinglish') return /\b(kya|kab|kaun|aap|aapko|aapke|hai|hoga|sahi|theek|kis|konsa|kaunsa|chahenge|karenge|liye|samay)\b/i.test(q);
  if(task==='time') return ['morning','afternoon','evening'].every(x=>q.toLowerCase().includes(x));
  return /\b(delivery|deliver|time|day|when|window|slot|address|home|work|correct|right)\b/i.test(q);
}
async function question(text,conversation,decision,request=fetch) {
  if(decision.offTopic || conversation.addressDraft) return null;
  const input=safeInput(text,conversation);
  const task=taskFor(decision,conversation,input);
  if(!task) return null;
  // Only a language, task and closed-set context can enter the prompt.
  const prompt='You are helping a parcel recipient in India. Write one natural, empathetic question in '+languages[input.language]+
    '. '+tasks[task]+' Use everyday words. Only the question, ending in ?. No greetings, statements, offers, names, dates, numbers or commitments.';
  try {
    const response=await request('http://127.0.0.1:11434/api/generate',{
      method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(18000),
      body:JSON.stringify({model,prompt,keep_alive:'45s',stream:false,options:{num_ctx:2048,num_predict:72,temperature:0.35}})
    });
    if(!response.ok) return null;
    const data=await response.json();
    const q=data.response?.trim();
    if(!validQuestion(q,input.language,task)) return null;
    return {text:task==='confirm'?q+'\n\n'+decision.summary:q,task,model:data.model};
  } catch {return null;}
}
module.exports={question,validQuestion,model,taskFor};
