const query = new URLSearchParams(location.search);
const standalone = typeof startPractice === 'function';
const restart = document.querySelector('#new-chat');
restart.onclick = () => location.assign('/chat.html');
let practiceSend;
let conversationId = query.get('id');
const body = document.querySelector('#chat-body');
let conversation;
let sending = false;
let revision = 0;
const form = document.querySelector('#chat-form');
const input = document.querySelector('#chat-input');
const statusLine = document.querySelector('#customer-status');

const replies = document.querySelector('#replies');
const prompts = {
  en: ['Yes','Change','Talk to a person','Pay online','Update address','Tomorrow morning','Tomorrow evening','Write a message…','Send','Conversation closed','Support team'],
  hi: ['हाँ','बदलें','एजेंट से बात करें','ऑनलाइन भुगतान','पता बदलें','कल सुबह','कल शाम','संदेश लिखें…','भेजें','बातचीत समाप्त','सहायता टीम'],
  hinglish: ['Haan','Change','Agent se baat','Online payment','Pata badalna hai','Kal subah','Kal shaam','Message likhein…','Bhejein','Chat band hai','Support team'],
  ta: ['ஆம்','மாற்றவும்','உதவியாளரிடம் பேச வேண்டும்','ஆன்லைனில் பணம் செலுத்த','முகவரி மாற்றம்','நாளை காலை','நாளை மாலை','செய்தி எழுதுங்கள்…','அனுப்பு','உரையாடல் முடிந்தது','உதவிக் குழு']
};

function showChoices(closed) {
  const labels = prompts[conversation.language] || prompts.en;
  document.documentElement.lang = conversation.language === 'hinglish' ? 'hi-Latn' : conversation.language;
  document.querySelector('#mode').textContent = conversation.human ? labels[10] : conversation.last_model ? conversation.last_model : 'Assistant';
  form.querySelector('button[type=submit]').textContent = labels[8];
  input.placeholder = labels[7];
  statusLine.textContent = closed ? labels[9] : '';
  form.hidden = closed;
  replies.replaceChildren();
  if (closed || conversation.human) return;
  const field = conversation.address_field;
  if (conversation.landmark_recovered) statusLine.textContent = 'I missed your landmark earlier. I have it now. What’s the six-digit delivery PIN code?';
  input.inputMode = field === 'pin' ? 'numeric' : 'text';
  if (field && conversation.language === 'en') {
    input.placeholder = {pin:'6-digit delivery PIN code',street:'House number and street',landmark:'Nearby landmark'}[field];
  }
  const choices = field ? [] : conversation.pending ? [0,1] : conversation.allowed.includes("address_update") ? [4] : [];
  if (!field && !conversation.pending && conversation.allowed.includes("reattempt")) {
    const calendar = document.createElement('div');
    calendar.className = 'calendar';
    const times = document.createElement('div');
    times.className = 'times';
    replies.append(calendar,times);
    const locale = {hi:'hi-IN', ta:'ta-IN'}[conversation.language] || 'en-IN';
    const dateLabel = new Intl.DateTimeFormat(locale,{weekday:'short',day:'numeric',month:'short',timeZone:'Asia/Kolkata'});
    const currentHour = Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit'}).format(new Date()));
    for (const day of conversation.days) {
      const date = new Date(day.date + 'T12:00:00+05:30');
      const today = dateLabel.format(date) === dateLabel.format(new Date());
      const options = day.options.filter((_,i) => !today || currentHour < [12,17,21][i]);
      if (!options.length) continue;
      const tab = document.createElement('button');
      tab.textContent = dateLabel.format(date);
      tab.onclick = () => {
        for (const sibling of calendar.children) sibling.setAttribute('aria-pressed', String(tab === sibling));
        times.replaceChildren();
        for (const option of options) {
          const button = document.createElement('button');
          button.textContent = option.split(', ')[1];
          button.onclick = () => sendChoice(option);
          times.append(button);
        }
      };
      calendar.append(tab);
      if (calendar.children.length === 1) tab.click();
    }
  }
  if (!field && !conversation.pending && conversation.reason === 'COD_NOT_READY' && conversation.allowed.includes('prepaid')) choices.unshift(3);
  if (!standalone) choices.push(2);
  for (const index of choices) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = labels[index];
    button.className = index === 2 ? 'help' : index === 0 ? 'confirm' : '';
    button.onclick = () => sendChoice(labels[index]);
    replies.append(button);
  }
}

function sendChoice(text) {
  if (sending || input.disabled) return;
  if (input.value.trim()) { statusLine.textContent = 'Send or clear your draft first.'; input.focus(); return; }
  input.value = text;
  form.requestSubmit();
}

function escapeText(value = '') {
  const node = document.createElement('span');
  node.textContent = String(value);
  return node.innerHTML;
}

const issueNames = {
  CUSTOMER_NOT_REACHABLE:'Missed delivery', ADDRESS_ISSUE:'Address correction',
  COD_NOT_READY:'Cash unavailable', CUSTOMER_REFUSED:'Delivery declined',
  FUTURE_DELIVERY_REQUESTED:'New date requested'
};
function showShipments({shipments,total}) {
  const picker = document.querySelector('#picker');
  picker.hidden=false;
  form.hidden=true;
  body.hidden=true;
  document.querySelector('#mode').textContent='Local pilot';
  document.querySelector('#shipment-id').textContent='Delivery support';
  document.querySelector('footer').textContent='Pilot data · Changes stay in the local simulator.';
  const search=document.querySelector('#shipment-search');
  const reason=document.querySelector('#pick-reason');
  const language=document.querySelector('#pick-language');
  const list=document.querySelector('#shipments');
  for(const [value,label] of Object.entries(issueNames)) reason.add(new Option(label,value));
  let limit=30;
  function renderList() {
    const query=search.value.trim().toLowerCase();
    const matches=shipments.filter(s=>(!reason.value || s.reason===reason.value) &&
      (!language.value || s.language===language.value) &&
      [s.brand,s.awb,s.city].join(' ').toLowerCase().includes(query));
    document.querySelector('#match-count').textContent = matches.length+' open · '+total+' in pack';
    list.replaceChildren();
    for(const s of matches.slice(0,limit)) {
      const link=document.createElement('a');
      link.href='/chat.html?id='+encodeURIComponent(s.id);
      const title=document.createElement('strong');
      title.textContent=s.brand+' · '+(s.city || 'Delivery');
      const label=document.createElement('span');
      label.textContent=(issueNames[s.reason] || 'Delivery')+' · '+({hi:'हिन्दी',ta:'தமிழ்',en:'English',hinglish:'Hinglish'}[s.language] || s.language);
      const detail=document.createElement('small');
      detail.textContent=s.awb+(s.started?' · Resume chat':'');
      link.append(title,label,detail);
      list.append(link);
    }
    if (!matches.length) list.textContent=shipments.length?'No open shipments match. Try another filter.':'No open shipments yet. Refresh after the next sync.';
    if(matches.length>limit) {
      const more=document.createElement('button');
      more.textContent='Show more';
      more.onclick=()=>{limit+=30;renderList();};
      list.append(more);
    }
  }
  for (const control of [search,reason,language]) control.oninput=()=>{limit=30;renderList();list.scrollTop=0;};
  renderList();
}

function render() {
  const heading = {hi:'आपकी डिलीवरी',ta:'உங்கள் டெலிவரி',hinglish:'Aapki delivery'}[conversation.language] || 'Your delivery';
  body.innerHTML = `<div class="intro"><img src="/van.svg" alt="" width="166" height="69"><h1>${heading}</h1></div>` + (conversation.messages || []).map((message) => {
    const role = message.role === 'customer' ? 'customer' : message.role === 'human' ? 'human' : 'agent';
    return `<div class="bubble ${role}">${escapeText(message.text)}${message.clip ? `<audio controls preload="none" src="/api/chat/${encodeURIComponent(conversationId)}/notes/${encodeURIComponent(message.clip)}"></audio>` : ''}<time>${new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit' }).format(new Date(message.at))}</time></div>`;
  }).join('');
  if (conversation.demo && !standalone && !conversation.pilot) document.querySelector('footer').textContent='Demo · Use fictional details only. No real deliveries.';
  if (conversation.pilot) {
    body.querySelector('h1').textContent = conversation.brand + ' · ' + heading;
    restart.textContent='Shipments';
    document.querySelector('footer').textContent='Pilot shipment · Simulated changes only. Send STOP to opt out.';
  }
  body.scrollTop = body.scrollHeight;
  document.querySelector('#shipment-id').textContent = `${conversation.demo && !conversation.pilot ? 'Demo · ' : ''}${conversation.awb}`;
  const closed = conversation.status === 'resolved' || conversation.closed_by_agent;
  restart.hidden = !conversation.demo || conversation.visitor;
  if(conversation.visitor)document.querySelector('footer').textContent='Interactive demo · Replies appear in your demo inbox.';
  const receipt = document.querySelector('#receipt');
  receipt.hidden = !(closed && conversation.summary && conversation.outcome !== 'opt_out');
  receipt.textContent = receipt.hidden ? '' : (conversation.demo ? 'Simulated change · ' : 'Confirmed · ') + conversation.summary;
  if(closed || conversation.ringing)resetNote();
  showChoices(closed);
  speechTools.update(conversation);
  document.querySelector('#customer-status').classList.toggle('closed', closed);
  document.querySelector('#chat-input').disabled = closed;
  form.querySelector('button[type=submit]').disabled = closed || sending;
}

// A single read-only copy for this tab. Never cache a shipment or resend turns.
const archiveKey = 'relay-demo-last';
function showArchive() {
  let saved;
  try { saved = JSON.parse(sessionStorage.getItem(archiveKey)); } catch { return false; }
  if (!saved || saved.id !== conversationId || !Array.isArray(saved.messages)) return false;
  body.replaceChildren();
  for (const message of saved.messages) {
    const bubble = document.createElement('div');
    bubble.className = 'bubble ' + (message.role === 'customer' ? 'customer' : 'agent');
    bubble.textContent = message.text;
    body.append(bubble);
  }
  document.querySelector('#shipment-id').textContent = 'Demo history';
  document.querySelector('#mode').textContent = 'Read only';
  document.querySelector('#practice').hidden = true;
  form.hidden = input.disabled = true;
  replies.replaceChildren();
  restart.hidden = false;
  statusLine.textContent = 'This demo expired. Start a new chat to try again.';
  document.querySelector('footer').textContent = 'Saved in this tab only. No messages were resent.';
  body.scrollTop = body.scrollHeight;
  return true;
}
function setupDemo() {
  if (!conversation.demo || conversation.pilot || conversation.visitor || !conversation.awb.startsWith('DEMO-')) return;
  const issue = document.querySelector('#scenario');
  const lang = document.querySelector('#language');
  if (document.querySelector('#practice').hidden) {
    document.querySelector('#practice').hidden = false;
    issue.value = conversation.reason;
    lang.value = conversation.language;
    issue.onchange = lang.onchange = () => {
      location.assign('/chat.html?' + new URLSearchParams({reason:issue.value,language:lang.value}));
    };
  }
  try {
    sessionStorage.setItem(archiveKey,JSON.stringify({id:conversationId,messages:conversation.messages.slice(-80)}));
  } catch { /* Storage may be disabled. Chat still works. */ }
}

async function load() {
  if (!conversationId) {
    const created = await fetch('/api/demo/chat',{method:'POST',headers:{'Content-Type':'application/json','x-ops-password':sessionStorage.getItem('ops_key') || ''},
      body:JSON.stringify({reason:query.get('reason'),language:query.get('language')})});
    if(created.status>=500)throw Error('Delivery chat is temporarily unavailable.');
    if (created.ok) {
      const data=await created.json();
      if (data.shipments) return showShipments(data);
      conversationId=data.conversation_id;
    }
    if (conversationId && location.protocol==='https:') document.querySelector('footer').textContent='Public demo · Use fictional details only. No real deliveries.';
    if (!conversationId) throw new Error('Open a shipment from the inbox to start this chat.');
    history.replaceState(null,'','/chat.html?id='+encodeURIComponent(conversationId));
  }
  const current = ++revision;
  const response = await fetch(`/api/chat/${encodeURIComponent(conversationId)}`,{signal:AbortSignal.timeout(18000)});
  if(response.status>=500)throw Error('The server is waking up. Please try again.');
  const data = await response.json();
  if (response.status === 404 && current === revision && showArchive()) return;
  if (!response.ok) throw new Error(data.error || 'Unable to load chat.');
  if (current !== revision) return;
  if (statusLine.textContent.startsWith('Connection lost')) statusLine.textContent = '';
  if (JSON.stringify(conversation) === JSON.stringify(data.conversation)) return;
  conversation = data.conversation;
  voiceUI.incoming(conversation);
  setupDemo();
  render();
}

form.addEventListener('submit',event=>{
  event.preventDefault();
  sendMessage(input.value.trim());
});
async function sendMessage(text,voice=false){
  if (!text || sending || !conversation || input.disabled) return;
  if(!voice)resetNote();
  speechTools.stop();
  if (standalone) {
    practiceSend(text,voice);
    if(voice)speechTools.reply(conversation);
    return;
  }
  sending = true;
  revision++;
  form.querySelector('button[type=submit]').disabled = true;
  const pending = document.createElement('div');
  pending.className = 'bubble customer';
  pending.textContent = text;
  body.append(pending);
  body.scrollTop = body.scrollHeight;
  input.value = '';
  input.disabled = true;
  statusLine.textContent = conversation.local_model ? 'Thinking…' : 'Sending…';
  try {
    const slot_hint=await deviceSlot.infer(text,conversation);
    const response = await fetch('/api/chat/' + encodeURIComponent(conversationId) + '/messages', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, slot_hint, voice })
    });
    if (!response.ok) throw new Error('Unable to send. Check the chat before retrying.');
    input.disabled = false;
    statusLine.textContent = '';
    await load();
    if(voice)speechTools.reply(conversation);
  } catch (error) {
    input.disabled = false;
    input.value = text;
    statusLine.textContent = error.message;
  } finally {
    pending.remove();
    sending = false;
    form.querySelector('button[type=submit]').disabled = input.disabled;
    if (!input.disabled) input.focus();
  }
}

const resetNote=enableVoiceNotes();
if (standalone) {
  practiceSend=startPractice(practiceAgent);
} else startOnline();

async function startOnline() {
  try {
    await load();
    if(conversation && !input.disabled)form.hidden=false;
  } catch(error) {
    body.replaceChildren();
    const note=document.createElement('p');
    note.textContent=error.message;
    const retry=document.createElement('button');
    retry.textContent='Reconnect';
    retry.onclick=()=>{retry.disabled=true;startOnline();};
    const practice=document.createElement('a');
    practice.href='https://soumyagarg30.github.io/dellivery-ndr-rescue/';
    practice.rel='noreferrer';
    practice.textContent='Try a separate practice chat';
    body.append(note,retry,document.createElement('br'),practice);
    form.hidden=true;
    return;
  }
  if (!conversationId) return;
  setInterval(async () => {
    if (sending || input.disabled) return;
    if (document.hidden && (!conversation || (conversation.demo && !conversation.pilot && !conversation.visitor) ||
        conversation.human || conversation.messages.some(m=>m.role==='customer'))) return;
    try { await load(); }
    catch { statusLine.textContent = 'Connection lost. Reconnecting…'; }
  }, 3000);
}
