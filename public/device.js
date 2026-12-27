// Optional, already-installed browser model. No downloads or remote inference.
const deviceSlot = (() => {
  const terms=new Set(('after before around back break close closes coffee commute dawn daylight dinner early ends evening first gym home hours kids late leave lunch midday morning night noon office opens out past prefer reach returning school shift starts sunrise sunset supper tea tonight work breakfast brunch nap dinner rush daycare sunrise class classes midday afternoon school pickup commute nashta pehle baad shaam subah chai ghar raat khana खाना सुबह शाम रात चाय दफ्तर बाद पहले காலை மாலை இரவு வேலை உணவு பிறகு').split(' '));
  function words(text){
    if(/[\p{N}@?]|https?:|\b(?:stop|never|not|no|cannot|can.t|won.t|don.t|avoid|except|unavailable|nahi|nahin|cancel|return|address|landmark|pin|refund|agent|human|help)\b|नहीं|बंद|முடியாது|வேண்டாம்|நிறுத்து/iu.test(text))return [];
    return (text.toLowerCase().normalize('NFC').match(/[\p{L}\p{M}]+/gu)||[]).filter(t=>terms.has(t)).slice(0,18);
  }
  async function infer(text,c,model=globalThis.LanguageModel) {
    if(!model || !c || c.human || c.local_model || c.pending || c.address_field)return;
    const tokens=words(text);
    if(tokens.length<2 || tokens.some(t=>['morning','evening','afternoon'].includes(t)))return;
    let session;
    const signal=AbortSignal.timeout(3200);
    const run=async()=>{
      if(await model.availability()!=='available'||signal.aborted)return;
      session=await model.create({signal});
      if(signal.aborted){session.destroy();return;}
      const result=await session.prompt('Which delivery window does the customer prefer? Reply with only morning, afternoon, evening, or unknown. If ambiguous use unknown. Redacted time clues: '+tokens.join(' '),{signal});
      const value=result.trim().toLowerCase();
      if(['morning','afternoon','evening'].includes(value))return value;
    };
    try {
      return await Promise.race([run(),new Promise(resolve=>signal.addEventListener('abort',()=>resolve(),{once:true}))]);
    } catch {return;}
    finally {session?.destroy();}
  }
  return {words,infer};
})();
if(typeof module!=='undefined')module.exports=deviceSlot;
