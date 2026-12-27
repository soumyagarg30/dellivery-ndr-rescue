function enableVoiceNotes() {
  const mic=document.querySelector('#record-note');
  const tray=document.querySelector('#note-tray');
  const info=document.querySelector('#note-status');
  const audio=document.querySelector('#note-preview');
  const send=document.querySelector('#send-note');
  const stop=document.querySelector('#stop-note');
  const review=document.querySelector('#review-note');
  const transcript=document.querySelector('#transcript');
  const language=document.querySelector('#voice-language');
  const use=document.querySelector('#use-transcript');
  const retry=document.querySelector('#retry-note');
  let recording,stream,tick,url,blob,version=0;
  function release(){
    clearInterval(tick);
    stream?.getTracks().forEach(track=>track.stop());
    stream=null;
  }
  function reset(){
    version++;
    speechTools.cancel();
    transcript.value='';
    review.hidden=true;
    use.disabled=true;
    retry.disabled=false;
    if(recording?.state==='recording')recording.stop();
    release();
    if(url)URL.revokeObjectURL(url);
    audio.removeAttribute('src');
    audio.hidden=send.hidden=stop.hidden=tray.hidden=true;
    mic.disabled=false;
    blob=recording=url=null;
  }
  async function recognize(){
    const id=++version;
    speechTools.cancel();
    transcript.value='';
    retry.disabled=use.disabled=true;
    info.textContent='Preparing audio…';
    try{
      const preferred=({ta:'tamil',hi:'hindi',hinglish:'hindi',en:'english'})[conversation.language];
      const lang=language.value==='chat'?(preferred||'auto'):language.value;
      const text=await speechTools.transcribe(blob,lang,msg=>info.textContent=msg,()=>version===id);
      if(id!==version)return;
      transcript.value=text;
      use.disabled=!text;
      info.textContent=text?'Check what you said. Only this text goes to the chat.':'No clear speech. Try again or type below.';
    }catch{
      if(id===version)info.textContent='Couldn’t transcribe here. Check your connection, retry or type below.';
    }finally{if(id===version)retry.disabled=false;}
  }
  retry.onclick=recognize;
  language.onchange=()=>{if(blob && !review.hidden)recognize();};
  transcript.oninput=()=>{
    version++;
    speechTools.cancel();
    retry.disabled=false;
    use.disabled=!transcript.value.trim();
    info.textContent='Review before sending. The recording stays on this device.';
  };
  use.onclick=()=>{
    const text=transcript.value.trim();
    if(!text || sending || input.disabled)return;
    reset();
    sendMessage(text,true);
  };
  document.querySelector('#cancel-note').onclick=reset;
  window.addEventListener('pagehide',reset);
  stop.onclick=()=>{if(recording?.state==='recording')recording.stop();};
  mic.onclick=async()=>{
    if(!conversation || sending || input.disabled)return;
    if(input.value.trim()){statusLine.textContent='Send or clear your draft before recording.';return;}
    speechTools.stop();
    reset();
    const id=version;
    tray.hidden=false;
    mic.disabled=true;
    info.textContent='Allow microphone access. Review before sending.';
    try{
      if(!standalone && voiceUI.busy())throw Error();
      const media=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,noiseSuppression:true,echoCancellation:true,autoGainControl:true}});
      if(id!==version)return media.getTracks().forEach(t=>t.stop());
      stream=media;
      const chunks=[];
      recording=new MediaRecorder(stream,{audioBitsPerSecond:48000});
      recording.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      recording.onstop=()=>{
        if(id!==version)return;
        release();
        stop.hidden=true;
        blob=new Blob(chunks,{type:recording.mimeType.split(';')[0]});
        if(!blob.size || blob.size>510000){info.textContent='Try a shorter note.';return;}
        audio.src=url=URL.createObjectURL(blob);
        audio.hidden=false;
        send.hidden=standalone || (conversation.demo && !conversation.pilot && !conversation.visitor);
        review.hidden=false;
        use.textContent=conversation.human?'Send text to support':'Send transcript';
        recognize();
      };
      recording.start();
      stop.hidden=false;
      let left=30;
      info.textContent='Recording · 30s left';
      tick=setInterval(()=>{
        info.textContent='Recording · '+(--left)+'s left';
        if(!left)stop.click();
      },1000);
    }catch{
      release();
      info.textContent='Microphone unavailable. Check permission or type instead.';
    }
  };
  send.onclick=async()=>{
    if(!blob || sending || input.disabled)return;
    if(!confirm('Share this recording with the delivery desk for human review? Audio expires in 30 minutes.'))return;
    speechTools.cancel();
    const id=++version;
    send.disabled=use.disabled=retry.disabled=language.disabled=transcript.disabled=true;
    try{
      const data=await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result.split(',')[1]);
        reader.onerror=reject;
        reader.readAsDataURL(blob);
      });
      if(id!==version)return;
      const res=await fetch('/api/chat/'+encodeURIComponent(conversationId)+'/notes',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data,type:blob.type})
      });
      if(!res.ok)throw Error();
      reset();
      await load();
    }catch{info.textContent='Check the chat before retrying, or send text instead.';}
    finally{send.disabled=use.disabled=retry.disabled=language.disabled=transcript.disabled=false;}
  };
  return reset;
}
