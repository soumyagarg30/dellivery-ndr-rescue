// Audio travels directly between browsers. Signalling uses the existing chat permissions.
const voiceUI = (() => {
  const bar=document.createElement('aside');
  bar.setAttribute('aria-live','polite');
  bar.id='voice-bar';
  bar.hidden=true;
  document.body.append(bar);
  let active;
  const originalTitle=document.title;
  function display(message,buttons) {
    bar.hidden=false;
    bar.replaceChildren(document.createTextNode(message));
    for (const [name,handler] of Object.entries(buttons)) {
      const button=document.createElement('button');
      button.textContent=name;
      button.onclick=handler;
      bar.append(button);
    }
  }
  async function signal(call,body) {
    const res=await fetch('/api/'+(call.desk?'conversations':'chat')+'/'+encodeURIComponent(call.id)+'/voice',{
      headers:call.desk ? authHeaders() : {},method:body?'POST':'GET',body:JSON.stringify(body),
      signal:AbortSignal.timeout(8000),keepalive:body?.action==='end'
    });
    if (!res.ok) throw Error('Unavailable');
    return res.json();
  }
  function end(call,notify=true,message='') {
    if(active!==call)return;
    active=null;
    document.title=originalTitle;
    clearTimeout(call.timer);
    clearTimeout(call.limit);
    call.stream?.getTracks().forEach(t=>t.stop());
    call.pc?.close();
    if(call.audio)call.audio.srcObject=null;
    if(notify && call.sent)signal(call,{action:'end'}).catch(()=>{});
    bar.hidden=true;
    if(message)display(message,{Dismiss:()=>bar.hidden=true});
  }
  function controls(call,label) {
    const buttons={};
    const track=call.stream?.getAudioTracks()[0];
    if(track)buttons[track.enabled?'Mute':'Unmute']=()=>{
      track.enabled=!track.enabled;
      controls(call,label);
    };
    display(label,{...buttons,'End call':()=>end(call)});
  }
  async function poll(call) {
    try {
      const result=await signal(call);
      if(active!==call)return;
      if(result.state==='idle')return end(call,false);
      if(call.desk && result.sdp && !call.pc.remoteDescription)
        await call.pc.setRemoteDescription({type:'answer',sdp:result.sdp});
      if(active===call)call.timer=setTimeout(()=>poll(call),1500);
    } catch {end(call,true,'Call disconnected. Continue in chat.');}
  }
  async function connect(id,desk,test=false) {
    if(active)return;
    const call=active={id,desk};
    controls(call,'Allow microphone access to speak');
    call.limit=setTimeout(()=>end(call),11*60000);
    try {
      const stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(active!==call)return stream.getTracks().forEach(t=>t.stop());
      call.stream=stream;
      const pc=call.pc=new RTCPeerConnection({iceServers:[]});
      call.audio=new Audio();
      pc.ontrack=e=>{
        call.audio.srcObject=e.streams[0];
        call.audio.play().catch(()=>{
          if(active===call)display('Voice connected',{'Play audio':()=>call.audio.play(),'End call':()=>end(call)});
        });
      };
      pc.onconnectionstatechange=()=>{
        if(active!==call)return;
        if(pc.connectionState==='connected')controls(call,'Voice connected');
        if(['failed','disconnected'].includes(pc.connectionState))end(call,true,'Couldn’t connect. Continue in chat.');
      };
      pc.addTrack(stream.getAudioTracks()[0],stream);
      if(!desk){
        const offer=await signal(call);
        if(offer.state!=='ringing')return end(call,false);
        await pc.setRemoteDescription({type:'offer',sdp:offer.sdp});
      }
      await pc.setLocalDescription(desk?await pc.createOffer():await pc.createAnswer());
      if(pc.iceGatheringState!=='complete')await new Promise(resolve=>{
        pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete')resolve();};
        setTimeout(resolve,3000);
      });
      if(active!==call)return;
      controls(call,desk?'Calling customer…':'Connecting…');
      await signal(call,{test,action:desk?'offer':'answer',sdp:pc.localDescription.sdp});
      call.sent=true;
      if(active!==call)return signal(call,{action:'end'}).catch(()=>{});
      poll(call);
    } catch {end(call,true,'Voice unavailable. Check microphone access or continue in chat.');}
  }
  window.addEventListener('pagehide',()=>{if(active)end(active);});
  function incoming(c) {
    if(active)return;
    document.title=c.ringing?'Incoming delivery call':originalTitle;
    if(!c.ringing){bar.hidden=true;return;}
    const labels=({hi:['डिलीवरी टीम का कॉल','उठाएँ','अस्वीकार'],ta:['டெலிவரி அழைப்பு','ஏற்க','நிராகரி']})[c.language] ||
      ['Delivery desk calling','Answer','Decline'];
    display(labels[0],{[labels[1]]:()=>connect(c.id,false),[labels[2]]:()=>{
      document.title=originalTitle;
      bar.hidden=true;
      signal({id:c.id},{action:'end'}).catch(()=>{});
    }});
  }
  return {incoming,dial:(id,test)=>connect(id,true,test),busy:()=>!!active};
})();
