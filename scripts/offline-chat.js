// Included only in the standalone page. No remote calls, persistence or real orders.
function startPractice(agent) {
  const select = document.querySelector('#scenario');
  const {classify,copyFor,localDate,effectiveDayOffset,formatSlot} = agent;
  let state;
  const add = (role,text) => state.messages.push({role,text,at:new Date().toISOString()});
  function start() {
    const reason = select.value;
    const language = document.querySelector('#language').value;
    state = {language,reason,ndr:{reason_code:reason},awb:'Practice',demo:true,status:'active',
      allowed:['address_update','reattempt','prepaid','rto'],messages:[]};
    add('agent',copyFor(language).greeting[reason]);
    input.value = '';
    refresh();
  }
  function refresh() {
    state.address_field = agent.addressField(state.addressDraft);
    state.pending = Boolean(state.pendingAction);
    state.days = [0,1,2,3].filter(i=>effectiveDayOffset(i)===i).map(i=>({
      date:localDate(i),options:['morning','afternoon','evening'].map(slot=>formatSlot(state.language,i,slot))
    }));
    conversation=state;
    render();
  }
  function send(text,spoken=false) {
    if (state.status!=='active') return;
    const decision = classify(text,state);
    if(spoken && decision.type==='confirm'){
      decision.type='propose';
      decision.summary=state.pendingSummary;
    }
    const {copy,type,action,payload,summary,prompt} = decision;
    add('customer',text);
    state.language=decision.language;
    state.pendingAction=state.pendingPayload=null;
    let reply;
    switch (type) {
      case 'propose':
        state.pendingAction=action;
        state.pendingPayload=payload;
        state.pendingSummary=summary;
        state.addressDraft=state.slotDraft=null;
        reply=copy.confirm(summary);
        break;
      case 'confirm':
        state.status='resolved';
        state.outcome=action;
        state.summary=state.pendingSummary;
        reply={en:'Here’s the change you confirmed in this demo.',hi:'आपने डेमो में इस बदलाव की पुष्टि की।',hinglish:'Demo mein aapne ye change confirm kiya.',ta:'இந்த டெமோவில் மாற்றத்தை உறுதிப்படுத்தினீர்கள்.'}[state.language];
        break;
      case 'stop': state.status='resolved'; break;
      case 'abuse': state.status='resolved'; reply=copy.abuse; break;
      case 'handoff': reply='This practice chat has no live staff. You can keep trying delivery changes here.'; break;
      case 'clarify': reply=prompt; break;
      case 'greeting': reply=copy.greeting[state.reason]; break;
      case 'ask_slot': reply=prompt || copy.askSlot; break;
      case 'ask_address': reply=prompt || copy.askAddress; break;
      case 'no_promise': reply=copy.noPromise; break;
      default: reply=copy.redirect;
    }
    if (reply) add('agent',decision.notice ? decision.notice + ' ' + reply : reply);
    input.value='';
    refresh();
    if (!input.disabled) input.focus();
  }
  document.querySelector('#practice').hidden=false;
  select.onchange=document.querySelector('#language').onchange=start;
  document.querySelector('#new-chat').onclick=start;
  start();
  return send;
}
