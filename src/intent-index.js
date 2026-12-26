// Small on-device nearest-neighbour model for the no-key runtime.
// Training utterances are authored examples, separate from the pilot evaluation.
const examples={
  morning:['before i leave for work','when the sun rises','at sunrise','at dawn','after breakfast','before my commute','before school starts','first thing in the day','early in the day','office jaane se pehle','nashta ke baad','सुबह जल्दी','नाश्ते के बाद','காலை உணவுக்குப் பிறகு'],
  afternoon:['on my lunch break','around lunch time','at midday','around noon','middle of the day','when school lets out','lunch ke time','दोपहर के खाने पर','மதிய உணவு நேரம்'],
  evening:['when i get back from work','when my shift ends','once i leave the office','at sunset','after sundown','around dusk','after my commute','before dinner','back from the office','office se aane ke baad','office ke baad','shaam ko mummy ghar pe hongi','दफ्तर से लौटने के बाद','வேலை முடிந்ததும்'],
  handoff:['someone from your team talk to me','connect me to someone','speak to your team','a real person please','talk to a representative','get me a human','put me through to support','call an operator','kisi insaan se baat karni hai','किसी से बात करवा दो','ஒருவரிடம் பேச வேண்டும்'],
  pause:['let me check first','need to ask my family','check with my brother','i am unsure','hold on please','wait till i check','pehle ghar pe pooch lu','पहले पूछना है','கேட்டுச் சொல்கிறேன்'],
  payment:['send me a link to pay','can i use my card','switch to digital payment','use online instead','pay by card','card se pay karna hai'],
  address:['wrong location','driver went to the wrong place','correct my location','sent to the wrong building','location galat hai','गलत जगह','தவறான இடம்']
};
function tokens(text){
  return text.toLowerCase().normalize('NFC').match(/[\p{L}\p{M}]+/gu)||[];
}
function features(text){
  const words=tokens(text).filter(w=>!['i','the','my','a','please','is','me','to','in','an','can','it'].includes(w));
  return new Set([...words,...words.slice(1).map((w,i)=>words[i]+' '+w)]);
}
const rows=Object.entries(examples).flatMap(([label,phrases])=>phrases.map(phrase=>({label,terms:features(phrase)})));
const df=new Map();
for(const {terms} of rows) for(const term of terms) df.set(term,(df.get(term)||0)+1);
function weight(t){return Math.log((rows.length+1)/(1+(df.get(t)||0)))**2;}
function norm(terms){return Math.sqrt([...terms].reduce((n,t)=>n+weight(t),0));}
function predict(text){
  if(/\b(?:not|never|no|cannot|can't|won't|don't|nahi|nahin|unavailable|avoid|except)\b|नहीं|முடியாது/i.test(text))return null;
  const query=features(text.slice(0,320));
  const scores=new Map();
  for(const {label,terms} of rows){
    const overlap=[...terms].filter(t=>query.has(t));
    if(overlap.length<2 && !(terms.size===1 && overlap.length===1 && weight(overlap[0])>12))continue;
    const score=overlap.reduce((n,t)=>n+weight(t),0)/(norm(terms)*norm(query));
    scores.set(label,Math.max(scores.get(label)||0,score));
  }
  const [[label,score],second]=[...scores].sort((a,b)=>b[1]-a[1]).concat([[null,0],[null,0]]);
  if(!label || score<0.38 || score-second[1]<0.10)return null;
  const isTime=['morning','afternoon','evening'].includes(label);
  return {intent:isTime?'schedule':label,slot:isTime?label:'unknown',day:'unknown',model:'local similarity',inputTokens:0,outputTokens:0};
}
module.exports={predict};
