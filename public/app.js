const $ = (selector) => document.querySelector(selector);
const visiting=document.body.dataset.visitor==='true';
let visitorToken=visiting ? sessionStorage.getItem('relay_visit') : null;
const tmsKey = sessionStorage.getItem('tms_key') || '';
let opsKey = sessionStorage.getItem('ops_key') || '';
let events = [];
let conversations = [];
let selectedNdr = null;
let activeConversation = null;
let source = 'sandbox';
let loginRequired = false;

function authHeaders(extra = {}) {
  if(visiting)return {...extra,'x-demo-desk':visitorToken||''};
  return { ...extra, ...(tmsKey ? { 'x-tms-api-key': tmsKey } : {}), ...(opsKey ? { 'x-ops-password': opsKey } : {}) };
}

async function api(url, options = {}) {
  const response = await fetch(url, { ...options, headers: authHeaders(options.headers || {}) });
  const data = await response.json();
  if (response.status === 401 && data.error === 'Operations access is required') loginRequired = true;
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}

function escapeText(value = '') {
  const node = document.createElement('span');
  node.textContent = String(value);
  return node.innerHTML.replaceAll('"', '&quot;');
}

function reasonLabel(reason = '') {
  return reason.toLowerCase().replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function timeLabel(date) {
  return new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit' }).format(new Date(date));
}

const reasons = {
  CUSTOMER_NOT_REACHABLE: ['Couldn’t reach customer','Ask when the driver should come back. The customer can choose a day and time before confirming.'],
  ADDRESS_ISSUE: ['Address needs checking','Ask for the house number, street, a nearby landmark and the six-digit PIN code.'],
  COD_NOT_READY: ['Payment pending','Offer online payment or arrange another visit for cash on delivery.'],
  CUSTOMER_REFUSED: ['Delivery declined','Check whether the customer wants another attempt or would like to return the order.'],
  FUTURE_DELIVERY_REQUESTED: ['New date requested','Find a time that works over the next three days. Sundays are excluded.']
};
const languages = {hi:'Hindi',en:'English',hinglish:'Hinglish',ta:'Tamil'};
const panel = $('#conversation-panel');
function preview(row) {
  activeConversation = null;
  if (!row) { panel.innerHTML = '<p class="empty">Select a shipment to view its details.</p>'; return; }
  const [title,description] = reasons[row.reason_code] || [reasonLabel(row.reason_code),'Check the delivery details with the customer.'];
  const language = row.customer?.preferred_language || row.language || 'en';
  panel.innerHTML = `<div class="preview">
    <img src="/van.svg" alt="">
    <small>${escapeText(row.brand)} · ${escapeText(row.awb)}</small>
    <h2>${escapeText(title)}</h2><p>${escapeText(description)}</p>
    <dl><dt>Destination</dt><dd>${escapeText(row.address?.city || row.city || '—')}</dd>
    <dt>Chat language</dt><dd>${escapeText(languages[language] || language)}</dd>
    <dt>Payment</dt><dd>${escapeText(row.payment_mode === 'COD' ? 'Cash on delivery' : row.payment_mode || '—')}</dd></dl>
    <button class="primary" id="begin">Start chat →</button></div>`;
  $('#begin').onclick = async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    button.textContent = 'Starting…';
    try {
      const result = await api('/api/ndr/' + encodeURIComponent(row.awb) + '/start',{method:'POST'});
      if (selectedNdr?.awb === row.awb) await openConversation(result.conversation_id);
      await refresh();
    } catch (error) { button.disabled = false; button.textContent = 'Retry'; alert(error.message); }
  };
}

let queueReady = false;
let syncRetry;
function queueState(ready, label = '') {
  queueReady = ready;
  for (const control of document.querySelectorAll('#search,#reason-filter,#status-filter')) control.disabled = !ready;
  if (!ready) $('#queue-count').textContent = label;
}
queueState(false,'Loading…');
function renderQueue() {
  if (!queueReady || loginRequired) return;
  const query = $('#search').value.trim().toLowerCase();
  const reason = $('#reason-filter').value;
  const status = $('#status-filter').value;
  const byAwb = new Map(conversations.map(c => [c.awb,c]));
  const rows = events.filter(row => {
    const chat = byAwb.get(row.awb);
    return (!reason || row.reason_code === reason) && (row.awb + ' ' + row.brand).toLowerCase().includes(query)
      && (status === 'all' || (status === 'help' ? chat?.status === 'needs_ops' : !chat?.outcome));
  });
  if (source === 'pilot') $('#try-chat').disabled = !rows.length;
  $('#queue-count').textContent = rows.length + ' shown';
  $('#nav-count').textContent = events.filter(row => !byAwb.get(row.awb)?.outcome).length;
  if ((!activeConversation || document.activeElement?.matches('#search,#reason-filter,#status-filter')) && !rows.some(row => row.awb === selectedNdr?.awb)) {
    selectedNdr = rows[0];
    if (selectedNdr && byAwb.has(selectedNdr.awb)) renderConversation(byAwb.get(selectedNdr.awb));
    else preview(selectedNdr);
  }
  $('#ndr-list').innerHTML = rows.map(row => {
    const chat = byAwb.get(row.awb);
    const help = chat?.status === 'needs_ops';
    const label = chat?.outcome ? 'Closed' : help ? 'Needs help' : chat ? 'In progress' : 'New';
    const selected = selectedNdr?.awb === row.awb;
    return `<button class="ndr-row ${selected?'selected':''}" aria-pressed="${selected}" data-awb="${escapeText(row.awb)}">
      <span class="row-line"><strong>${escapeText(row.brand || 'Shipment')}</strong><span class="ndr-status ${help?'help':''}">${label}</span></span>
      <span class="reason">${escapeText(reasons[row.reason_code]?.[0] || reasonLabel(row.reason_code))}</span>
      <small>${escapeText(row.awb)} · ${escapeText(row.address?.city || row.city || '—')} · ${escapeText(languages[chat?.language || row.customer?.preferred_language || 'en'])}</small></button>`;
  }).join('') || '<p class="empty">No shipments match these filters.</p>';
}
function updateCallInfo(){
  const label=$('#call-info');
  const c=activeConversation;
  if(!label || !c)return;
  const seconds=Math.max(0,Math.ceil((c.reminder_due-Date.now())/1000));
  const time=[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
  label.textContent=[c.call_reason || 'Checking call availability…',c.reminder_due?'Reminder in '+time:'',
    c.can_test_call&&!c.can_call?'Sandbox test available now · Open Customer chat first':''].filter(Boolean).join(' · ');
}
setInterval(updateCallInfo,1000);

function renderConversation(conversation, timeline = []) {
  activeConversation = conversation;
  panel.dataset.timelineId = timeline.length ? conversation.id : '';
  const customerName = conversation.ndr?.customer?.name || `Customer · ${conversation.awb}`;
  const takeover = conversation.human_takeover;
  const result = {reattempt:'Reattempt scheduled',address_update:'Address updated',prepaid:'Prepaid requested',rto:'Return confirmed',opt_out:'Opted out'}[conversation.outcome];
  const closed = conversation.status === 'resolved' || conversation.closed_by_agent;
  $('#conversation-panel').innerHTML = `<div class="chat-head"><div class="chat-person"><div><strong>${escapeText(customerName)}</strong><small>${escapeText(conversation.awb)} · ${escapeText(conversation.language || 'en')}</small></div></div>
    <div class="chat-actions"><button class="small-button" id="call-customer">Voice call</button><a class="small-button" href="/chat.html?id=${encodeURIComponent(conversation.id)}" target="_blank" rel="noopener">Customer chat ↗</a><button class="small-button" id="takeover-button">${takeover ? 'Resume AI assistant' : 'Take over'}</button><button class="small-button" id="close-chat">Close</button></div></div>
    <div class="chat-meta"><span>Brand <b>${escapeText(conversation.ndr?.brand || '—')}</b></span><span>Reason <b>${escapeText(reasonLabel(conversation.ndr?.reason_code))}</b></span><span>Status <b>${escapeText(reasonLabel(conversation.status))}</b></span></div>
    <div id="call-info"></div>
    ${result ? `<div class="outcome"><strong>${(visiting || source==='pilot')?'Simulated · ':''}${result}</strong> ${conversation.outcome==='opt_out'?'':escapeText(conversation.pendingSummary || '')}</div>` : ''}
    <div class="chat-body" id="chat-body"><div class="chat-date">${escapeText(conversation.awb)}</div>${(conversation.messages || []).map((message) => `<div class="bubble ${escapeText(message.role)}">${escapeText(message.text)}${message.clip ? `<audio controls preload="none" src="/api/chat/${encodeURIComponent(conversation.id)}/notes/${encodeURIComponent(message.clip)}"></audio>` : ''}<time>${timeLabel(message.at)}</time></div>`).join('')}</div>
    <form class="chat-composer" id="chat-form"><input id="chat-input" placeholder="Reply to customer…" autocomplete="off"><button class="send-button">Send reply</button></form>
    <details class="timeline"><summary>Shipment timeline · ${(timeline || []).length} events</summary>${(timeline || []).slice().reverse().map((item) => `<div class="timeline-item"><b>${escapeText(reasonLabel(item.type))}</b>${escapeText(item.type==='pincode.checked' ? (item.serviceable ? 'Serviceable' : 'Outside delivery area') : item.action || item.reason_code || item.reason || '')}<time> · ${timeLabel(item.at)}</time></div>`).join('')}</details>`;
  updateCallInfo();
  $('#call-customer').disabled=!(conversation.can_call || conversation.can_test_call);
  $('#call-customer').onclick=()=>{
    if(voiceUI.busy())return alert('End your current call first.');
    const test=!conversation.can_call;
    if(test && !confirm('Start a sandbox test call? Open Customer chat in another tab first. Only that browser chat will ring.'))return;
    voiceUI.dial(conversation.id,test);
  };
  if (closed || !takeover) $('#chat-form').style.display = 'none';
  $('#takeover-button').disabled = closed;
  $('#chat-body').scrollTop = $('#chat-body').scrollHeight;
  $('#close-chat').onclick = () => {
    activeConversation = selectedNdr = null;
    panel.innerHTML = '<p class="empty">Choose another shipment from the inbox.</p>';
    document.querySelectorAll('.ndr-row.selected').forEach(row => { row.classList.remove('selected'); row.setAttribute('aria-pressed','false'); });
    $('#search').focus();
  };
  $('#takeover-button').onclick = async () => {
    try {
      await api(`/api/conversations/${conversation.id}/${takeover?'resume':'takeover'}`, { method: 'POST' });
      await openConversation(activeConversation.id);
    } catch (error) { alert(error.message); }
  };
  $('#chat-form').onsubmit = async (event) => {
    event.preventDefault();
    const text = $('#chat-input').value.trim();
    if (!text) return;
    $('#chat-input').value = '';
    try {
      if (!activeConversation.human_takeover) return;
      await api(`/api/conversations/${activeConversation.id}/reply`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
      await openConversation(activeConversation.id);
      await refresh();
    } catch (error) { alert(error.message); }
  };
}

async function openConversation(id) {
  const data = await api(`/api/conversations/detail?id=${encodeURIComponent(id)}`);
  if (data.conversation.awb === selectedNdr?.awb) renderConversation(data.conversation, data.timeline);
}

async function refresh() {
  const [ndrData, conversationData, metrics] = await Promise.all([
    api('/api/ndr'), api('/api/conversations'), api('/api/metrics')
  ]);
  events = ndrData.events || [];
  $('#try-chat').hidden = !['demo','pilot'].includes(ndrData.source);
  source = ndrData.source;
  $('#recovery').hidden = !metrics.recovery_enabled || !!tmsKey;
  loginRequired = false;
  $('#settings-button').textContent = visiting?'New demo':'Settings';
  conversations = conversationData.conversations || [];
  $('#source-label').textContent = source === 'demo' ? 'Demo data · add your TMS key to connect' : 'TMS sandbox connected';
  $('#connection-label').textContent = source === 'demo' ? 'Demo mode' : ndrData.feed?.failed ? 'Sync failed · retrying' : ndrData.feed?.running ? 'Syncing shipments…' : 'TMS connected';
  if (ndrData.feed) $('#source-label').textContent = 'Automatic intake · ' + (ndrData.feed.last_success ? 'Last sync ' + timeLabel(ndrData.feed.last_success) : 'Waiting for first full sync');
  if (source === 'pilot') {
    $('#connection-label').textContent = 'Local simulator';
    $('#source-label').textContent = 'Pilot pack · Simulated writes · ' + events.length + ' shipments loaded';
  }
  if(visiting){
    guideVisitor();
    $('#connection-label').textContent='Public demo';
    $('#source-label').textContent='Sample shipments · Changes stay in your demo';
  }
  clearTimeout(syncRetry);
  queueState(events.length > 0);
  if (!events.length) {
    const syncing = ndrData.feed?.running;
    const failed = ndrData.feed?.failed;
    $('#queue-count').textContent = syncing ? 'Syncing…' : failed ? 'Retrying…' : '0 shipments';
    $('#ndr-list').textContent = syncing ? 'Loading the first shipments. This list updates automatically.' :
      failed ? 'Shipment sync failed. The server will retry automatically.' : 'No shipments in this feed. Refresh to check for new deliveries.';
    if (syncing || failed) syncRetry = setTimeout(reloadQueue, syncing ? 1800 : 10000);
  }
  $('#source-label').textContent += metrics.model ? ' · Model configured: ' + metrics.model : ' · Local rules only';
  $('#metric-contacted').textContent = metrics.contacted;
  $('#metric-resolved').textContent = metrics.resolved;
  $('#metric-rate').textContent = `${metrics.rescued_pct}%`;
  $('#metric-time').textContent = metrics.median_minutes_to_resolve === null ? '—' : metrics.median_minutes_to_resolve;
  $('#metric-cost').textContent = metrics.cost_per_rescued_inr == null ? "—" : `₹${Number(metrics.cost_per_rescued_inr).toFixed(2)}`;
  const count=metrics.confirmed_cod_shipments;
  const rupees=n=>'₹'+n.toLocaleString('en-IN');
  $('#metric-savings').textContent=count ? rupees(count*150)+'–'+rupees(count*200) : '₹0';
  $('#impact-note').textContent=(visiting?'Simulation. ':'')+count+' COD shipment'+(count===1?'':'s')+' with confirmed changes. At ₹150–₹200 per return, this assumes every change prevents a return. Actual deliveries are unverified.';
  renderQueue();
  await syncChat();
}

$('#ndr-list').addEventListener('click', async (event) => {
  const row = event.target.closest('[data-awb]');
  if (!row) return;
  selectedNdr = events.find(item => item.awb === row.dataset.awb);
  const chat = conversations.find(c => c.awb === selectedNdr.awb);
  if (chat) {
    renderConversation(chat);
    await openConversation(chat.id).catch(error => alert(error.message));
  } else preview(selectedNdr);
  renderQueue();
  if (matchMedia('(max-width:800px)').matches) panel.scrollIntoView({block:'start'});
});
$('#search').addEventListener('input', renderQueue);
$('#reason-filter').addEventListener('change', renderQueue);
$('#status-filter').addEventListener('change', renderQueue);
$('#refresh-button').onclick = reloadQueue;
$('#dismiss-settings').onclick = $('.dialog-close').onclick = () => $('#settings-dialog').close();
$('#settings-button').onclick = () => {
  if(visiting){
    if(confirm('Start over with five new sample shipments?')){
      sessionStorage.removeItem('relay_visit');
      location.reload();
    }
    return;
  }
  const custom = !loginRequired && source !== 'pilot' && (source === 'demo' || !!tmsKey);
  $('#settings-title').textContent = loginRequired ? 'Operator sign in' :
    source === 'pilot' ? 'Pilot simulator' : source === 'demo' ? 'Demo shipments' : 'Shipment source';
  $('#settings-info').textContent = loginRequired ? 'Enter the operator password to open the inbox. Customers can use the chat without signing in.' :
    source === 'pilot' ? 'You’re using the supplied pilot events. Changes are simulated. No setup is needed.' :
    source === 'demo' ? 'You can try customer chat with fictional orders. No setup is needed.' :
    tmsKey ? 'This tab uses your sandbox key.' :
    source === 'tms' ? 'The server connects to the official shipment sandbox. Select a shipment and open Customer chat to try it. Confirmed changes update the sandbox.' :
    'Waiting for shipment information. Close this panel and refresh the inbox.';
  $('#ops-login').hidden = !loginRequired;
  $('#sandbox-settings').hidden = !custom;
  $('#sandbox-settings').open = custom && !!tmsKey;
  $('#save-settings').hidden = !loginRequired && !$('#sandbox-settings').open;
  $('#sandbox-settings').ontoggle = () => { $('#save-settings').hidden = !loginRequired && !$('#sandbox-settings').open; };
  $('#save-settings').textContent = loginRequired ? 'Sign in' : 'Save';
  $('#tms-key').value = tmsKey;
  $('#ops-key').value = '';
  $('#settings-dialog').showModal();
  if (loginRequired) $('#ops-key').focus();
};
$('#settings-form').onsubmit = (event) => {
  if (event.submitter?.id !== 'save-settings') return;
  event.preventDefault();
  if (loginRequired) sessionStorage.setItem('ops_key', $('#ops-key').value);
  else sessionStorage.setItem('tms_key', $('#tms-key').value.trim());
  $('#settings-dialog').close();
  location.reload();
};
function guideVisitor(){
  const link=$('#walk-chat');
  const row=events.find(e=>e.reason_code==='CUSTOMER_NOT_REACHABLE');
  const chat=conversations.find(c=>c.awb===row?.awb);
  link.hidden=!chat || !!chat.outcome || !!chat.closed_by_agent;
  if(link.hidden){
    $('#walk-title').textContent='Review the result';
    $('#walk-hint').textContent='Open Performance or expand the shipment timeline. Choose New demo to start over. Changes are simulated.';
    return;
  }
  link.href='/chat.html?id='+encodeURIComponent(chat.id);
  $('#walk-title').textContent='Try a missed delivery · '+row.brand;
  $('#walk-hint').textContent=chat.human
    ? 'Support is handling this chat. Resume the assistant from the shipment to try scheduling. Changes are simulated.'
    : 'Send “tomorrow morning”, then “actually evening”. Confirm the new time and check Performance here. Changes are simulated.';
}

async function reloadQueue() {
  try { await refresh(); } catch (error) { showQueueError(error); }
}
function showQueueError(error) {
  if(visiting){
    $('#connection-label').textContent='Demo unavailable';
    $('#ndr-list').innerHTML='<div class="empty"><p>Reload to reconnect to your demo.</p><button id="reload-demo">Reload</button></div>';
    $('#reload-demo').onclick=()=>location.reload();
    return;
  }
  if (loginRequired) {
    $('#recovery').hidden = true;
    queueState(false,'Locked');
    $('#connection-label').textContent = 'Operator access';
    panel.innerHTML = '<div class="empty"><h2>Operator sign in</h2><p>Use your ops password to view this inbox.</p><button class="primary" id="unlock">Sign in to the inbox</button></div>';
    $('#unlock').onclick = () => $('#settings-button').click();
    $('#settings-button').textContent = 'Sign in';
    $('#ndr-list').innerHTML = '<div class="empty"><p>Sign in to view shipments and manage delivery issues.</p><a href="/chat.html">Open customer chat</a></div>';
    return;
  }
  $('#connection-label').textContent = 'Connection issue';
  if (queueReady) return;
  queueState(false,'Offline');
  $('#ndr-list').innerHTML = `<div class="empty"><p>${escapeText(error.message)}<br><br>Check the TMS key or ops access password in connection settings.</p></div>`;
}
async function openDesk(){
  if(visiting){
    $('.desk').textContent='Interactive demo';
    $('#settings-button').textContent='New demo';
    $('#connection-label').textContent='Opening demo…';
    $('#ndr-list').textContent='Preparing your sample shipments…';
    const response=await fetch('/api/demo/desk',{method:'POST',headers:authHeaders({'x-demo-start':'1'})});
    if(!response.ok)throw Error('Could not open the demo.');
    visitorToken=(await response.json()).token;
    sessionStorage.setItem('relay_visit',visitorToken);
  }
  await reloadQueue();
  setInterval(reloadQueue,visiting?15000:60000);
}
openDesk().catch(showQueueError);

$('#try-chat').onclick = () => {
  if (source !== 'pilot') return location.assign('/chat.html');
  const chat = conversations.find(c=>c.awb===selectedNdr?.awb);
  const target = chat && !chat.outcome && !chat.closed_by_agent ? '/chat.html?id='+encodeURIComponent(chat.id) : '/chat.html';
  window.open(target,'_blank','noopener');
};

async function syncChat() {
  const id = activeConversation?.id;
  if (!id || document.hidden) return;
  const data = await api('/api/conversations/detail?id=' + encodeURIComponent(id));
  if (activeConversation?.id !== id) return;
  if (JSON.stringify(activeConversation) === JSON.stringify(data.conversation) && panel.dataset.timelineId === id) return;
  const draft = $('#chat-input').value;
  const editing = document.activeElement === $('#chat-input');
  const changedStatus = activeConversation.status !== data.conversation.status;
  renderConversation(data.conversation, data.timeline);
  if (changedStatus) {
    conversations = conversations.map(c=>c.id===id?data.conversation:c);
    renderQueue();
    if(visiting)void reloadQueue();
  }
  $('#chat-input').value = draft;
  if (editing) $('#chat-input').focus();
}
setInterval(() => syncChat().catch(() => {}), 3000);

const backupKey='relay-encrypted-desk-v1';
function backupInfo(message='') {
  try {
    const copy=JSON.parse(localStorage.getItem(backupKey));
    $('#restore-copy').disabled=$('#clear-copy').disabled=!copy;
    $('#backup-info').textContent=message || (copy ? copy.count+' chats · '+new Date(copy.at).toLocaleString() : 'No copy saved on this device.');
  } catch { $('#backup-info').textContent='Browser storage unavailable.'; }
}
$('#recovery').ontoggle=()=>backupInfo();
$('#save-copy').onclick=async()=>{
  try {
    if(localStorage.getItem(backupKey) && !confirm('Replace your previous recovery copy?'))return;
    const data=await api('/api/desk-backup');
    localStorage.setItem(backupKey,JSON.stringify(data));
    backupInfo();
  } catch(e){backupInfo(e.message);}
};
$('#restore-copy').onclick=async()=>{
  try {
    const data=await api('/api/desk-backup',{method:'POST',body:localStorage.getItem(backupKey)});
    backupInfo(data.restored+' conversations restored. Existing conversations were kept.');
    await reloadQueue();
  } catch(e){backupInfo(e.message);}
};
$('#clear-copy').onclick=()=>{
  if(confirm('Delete the saved recovery copy on this device?')){
    localStorage.removeItem(backupKey);
    backupInfo();
  }
};
