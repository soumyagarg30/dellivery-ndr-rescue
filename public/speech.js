const speechTools=(()=>{
  let worker,request=0,job;
  function cancel(){
    if(!job)return;
    clearTimeout(job.timer);
    job.reject(Error('Cancelled'));
    job=null;
    worker?.terminate();
    worker=null;
  }
  async function transcribe(blob,language,progress,valid){
    const ctx=new OfflineAudioContext(1,1,16000);
    const decoded=await ctx.decodeAudioData(await blob.arrayBuffer());
    if(!valid())throw Error('Cancelled');
    const samples=decoded.getChannelData(0).slice(0,16000*30);
    let peak=0;
    for(const s of samples)peak=Math.max(peak,Math.abs(s));
    if(peak<0.008)return '';
    const gain=Math.min(6,0.85/peak);
    if(gain>1)for(let i=0;i<samples.length;i++)samples[i]*=gain;
    let voiced=0;
    for(const s of samples)if(Math.abs(s)>0.008)voiced++;
    if(voiced<800 || samples.length<4000)return '';
    cancel();
    progress('Loading Whisper on this device · about 270 MB the first time');
    worker ||= new Worker(new URL('whisper.js?v=small1',location.href),{type:'module'});
    const id=++request;
    return new Promise((resolve,reject)=>{
      job={reject,timer:setTimeout(cancel,180000)};
      worker.onerror=cancel;
      worker.onmessage=({data})=>{
        if(data.id!==id || !job)return;
        if(data.phase)return progress('Transcribing on this device…');
        if(data.error)return cancel();
        clearTimeout(job.timer);
        job=null;
        resolve(data.text);
      };
      worker.postMessage({id,samples,language},[samples.buffer]);
    });
  }
  const output=document.querySelector('#speak-reply');
  const toggle=document.querySelector('#read-aloud');
  function stop(){window.speechSynthesis?.cancel();}
  function speak(message){
    if(!message || message.role!=='agent' || !message.text || document.hidden)return;
    const synth=window.speechSynthesis;
    const lang=/[஀-௿]/u.test(message.text)?'ta':/[ऀ-ॿ]/u.test(message.text)?'hi':
      'en';
    const voices=synth?.getVoices().filter(v=>v.localService && v.lang.toLowerCase().startsWith(lang))||[];
    const voice=voices.find(v=>/[-_]in$/i.test(v.lang)) || voices[0];
    if(!voice){
      statusLine.textContent='No matching offline voice is available on this device.';
      return;
    }
    stop();
    const utterance=new SpeechSynthesisUtterance(message.text);
    utterance.voice=voice;
    utterance.lang=voice.lang;
    utterance.onerror=e=>{if(!['interrupted','canceled'].includes(e.error))statusLine.textContent='Tap Listen to retry playback.';};
    synth.speak(utterance);
  }
  if(window.speechSynthesis)window.speechSynthesis.getVoices();
  output.onclick=()=>speak(conversation?.messages.at(-1));
  toggle.onchange=()=>{if(!toggle.checked)stop();};
  window.addEventListener('pagehide',()=>{stop();cancel();});
  function update(c){
    output.hidden=!window.speechSynthesis || c.messages.at(-1)?.role!=='agent' || c.outcome==='opt_out' || c.ringing;
    if(c.outcome==='opt_out'||c.ringing)stop();
  }
  return {cancel,transcribe,stop,update,reply(c){
    if(toggle.checked && !c.human && !c.ringing && c.outcome!=='opt_out')speak(c.messages.at(-1));
  }};
})();
