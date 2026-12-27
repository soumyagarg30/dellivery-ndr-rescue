function enableVoiceNotes() {
  const mic=document.querySelector('#record-note');
  const tray=document.querySelector('#note-tray');
  const info=document.querySelector('#note-status');
  const audio=document.querySelector('#note-preview');
  const send=document.querySelector('#send-note');
  const stop=document.querySelector('#stop-note');
  let recording,stream,tick,url,blob,version=0;
  function release(){
    clearInterval(tick);
    stream?.getTracks().forEach(track=>track.stop());
    stream=null;
  }
  function reset(){
    version++;
    if(recording?.state==='recording')recording.stop();
    release();
    if(url)URL.revokeObjectURL(url);
    audio.removeAttribute('src');
    audio.hidden=send.hidden=stop.hidden=tray.hidden=true;
    mic.disabled=false;
    blob=recording=url=null;
  }
  document.querySelector('#cancel-note').onclick=reset;
  window.addEventListener('pagehide',reset);
  stop.onclick=()=>{if(recording?.state==='recording')recording.stop();};
  mic.onclick=async()=>{
    if(!conversation || sending || input.disabled)return;
    reset();
    const id=version;
    tray.hidden=false;
    mic.disabled=true;
    info.textContent='Allow microphone access. Review before sending.';
    try{
      if(!standalone && voiceUI.busy())throw Error();
      const media=await navigator.mediaDevices.getUserMedia({audio:true});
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
        send.hidden=standalone;
        info.textContent=standalone?'Practice playback only.':conversation.demo&&!conversation.pilot&&!conversation.visitor?
          'Demo only · Use fictional details.':'Send to the delivery team for review. Audio expires in 30 minutes.';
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
    const id=version;
    send.disabled=true;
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
    finally{send.disabled=false;}
  };
  return reset;
}
