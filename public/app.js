const $ = (selector) => document.querySelector(selector);
const tmsKey = sessionStorage.getItem('tms_key') || '';
let opsKey = sessionStorage.getItem('ops_key') || '';
let events = [];
let conversations = [];
let selectedNdr = null;
let activeConversation = null;
let source = 'sandbox';

function authHeaders(extra = {}) {
  return { ...extra, ...(tmsKey ? { 'x-tms-api-key': tmsKey } : {}), ...(opsKey ? { 'x-ops-password': opsKey } : {}) };
}

async function api(url, options = {}) {
  const response = await fetch(url, { ...options, headers: authHeaders(options.headers || {}) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}

function escapeText(value = '') {
  const node = document.createElement('span');
  node.textContent = String(value);
  return node.innerHTML;
}

function reasonLabel(reason = '') {
  return reason.toLowerCase().replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function timeLabel(date) {
  return new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit' }).format(new Date(date));
}

function renderQueue() {
  const query = $('#search').value.toLowerCase();
  const reason = $('#reason-filter').value;
  const status = $('#status-filter').dataset.status;
  const activeByAwb = new Map(conversations.map((conversation) => [conversation.awb, conversation]));
  const rows = events.filter((event) => {
    const conversation = activeByAwb.get(event.awb);
    const eventStatus = conversation?.outcome ? 'resolved' : conversation ? 'active' : 'open';
    return (!reason || event.reason_code === reason)
      && (!query || `${event.awb} ${event.brand}`.toLowerCase().includes(query))
      && (status === 'all' || status === eventStatus || (status === 'open' && eventStatus === 'active'));
  });
  $('#queue-count').textContent = rows.length;
  $('#nav-count').textContent = rows.filter((row) => !activeByAwb.has(row.awb)).length;
  $('#ndr-list').innerHTML = rows.length ? rows.map((event) => {
    const conversation = activeByAwb.get(event.awb);
    const eventStatus = conversation?.outcome ? 'Resolved' : conversation?.status === 'needs_ops' ? 'Needs help' : conversation ? 'Active' : 'Needs contact';
    const statusClass = conversation?.outcome ? 'done' : conversation ? 'active' : '';
    return `<article class="ndr-row ${selectedNdr?.awb === event.awb ? 'selected' : ''}" data-awb="${escapeText(event.awb)}">
      <div class="ndr-main"><div class="ndr-top"><strong>${escapeText(event.awb)}</strong><span class="brand-label">${escapeText(event.brand || 'Brand')}</span></div>
      <div class="reason">${escapeText(reasonLabel(event.reason_code))}</div>
      ${conversation ? `<button class="start-btn" data-conversation="${escapeText(conversation.id)}">Open conversation →</button>` : `<button class="start-btn" data-start="${escapeText(event.awb)}">Start chat →</button>`}</div>
      <span class="ndr-status ${statusClass}">${eventStatus}</span></article>`;
  }).join('') : '<div class="empty"><p>No NDRs match these filters.</p></div>';
}

function renderConversation(conversation, timeline = []) {
  activeConversation = conversation;
  const customerName = conversation.ndr?.customer?.name || `Customer · ${conversation.awb}`;
  const takeover = conversation.human_takeover;
  const closed = conversation.status === 'resolved' || conversation.closed_by_agent;
  $('#conversation-panel').innerHTML = `<div class="chat-head"><div class="chat-person"><div class="customer-avatar">✳</div><div><strong>${escapeText(customerName)}</strong><small>${escapeText(conversation.awb)} · ${escapeText(conversation.language || 'en')}</small></div></div>
    <div class="chat-actions"><a class="small-button" href="/chat.html?id=${encodeURIComponent(conversation.id)}" target="_blank" rel="noopener">Customer chat ↗</a><button class="small-button" id="takeover-button">${takeover ? 'Human has taken over' : 'Take over'}</button><button class="small-button primary" id="close-chat">Close</button></div></div>
    <div class="chat-meta"><span>Brand <b>${escapeText(conversation.ndr?.brand || '—')}</b></span><span>Reason <b>${escapeText(reasonLabel(conversation.ndr?.reason_code))}</b></span><span>Status <b>${escapeText(reasonLabel(conversation.status))}</b></span></div>
    <div class="chat-body" id="chat-body"><div class="chat-date">TODAY · ${escapeText(conversation.awb)}</div>${(conversation.messages || []).map((message) => `<div class="bubble ${escapeText(message.role)}">${escapeText(message.text)}<time>${timeLabel(message.at)}</time></div>`).join('')}</div>
    <form class="chat-composer" id="chat-form"><input id="chat-input" placeholder="${takeover ? 'Reply to customer…' : 'Simulate a customer reply…'}" autocomplete="off"><button class="send-button">${takeover ? 'Send reply' : 'Send'}</button></form>
    <details class="timeline"><summary>Shipment timeline · ${(timeline || []).length} events</summary>${(timeline || []).slice().reverse().map((item) => `<div class="timeline-item"><b>${escapeText(reasonLabel(item.type))}</b>${escapeText(item.action || item.reason_code || item.reason || '')}<time> · ${timeLabel(item.at)}</time></div>`).join('')}</details>`;
  $('#chat-form').hidden = closed;
  if (closed) $('#chat-form').style.display = 'none';
  $('#takeover-button').disabled = closed;
  $('#chat-body').scrollTop = $('#chat-body').scrollHeight;
  $('#close-chat').onclick = () => { activeConversation = null; $('#conversation-panel').innerHTML = '<div class="conversation-empty"><div class="empty-icon">✳</div><h3>Your rescue desk</h3><p>Select an NDR to start a multilingual conversation, or choose an active conversation from the inbox.</p></div>'; };
  $('#takeover-button').onclick = async () => {
    try {
      if (!activeConversation.human_takeover) await api(`/api/conversations/${activeConversation.id}/takeover`, { method: 'POST' });
      await openConversation(activeConversation.id);
    } catch (error) { alert(error.message); }
  };
  $('#chat-form').onsubmit = async (event) => {
    event.preventDefault();
    const text = $('#chat-input').value.trim();
    if (!text) return;
    $('#chat-input').value = '';
    try {
      if (activeConversation.human_takeover) {
        await api(`/api/conversations/${activeConversation.id}/reply`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
      } else {
        await api(`/api/conversations/${activeConversation.id}/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
      }
      await openConversation(activeConversation.id);
      await refresh();
    } catch (error) { alert(error.message); }
  };
}

async function openConversation(id) {
  const data = await api(`/api/conversations/detail?id=${encodeURIComponent(id)}`);
  renderConversation(data.conversation, data.timeline);
}

async function refresh() {
  const [ndrData, conversationData, metrics] = await Promise.all([
    api('/api/ndr'), api('/api/conversations'), api('/api/metrics')
  ]);
  events = ndrData.events || [];
  $('#try-chat').hidden = ndrData.source !== 'demo';
  source = ndrData.source;
  conversations = conversationData.conversations || [];
  $('#source-label').textContent = source === 'demo' ? 'Demo data · add your TMS key to connect' : 'TMS sandbox connected';
  $('#connection-label').textContent = source === 'demo' ? 'Demo mode' : 'TMS connected';
  $('#metric-contacted').textContent = metrics.contacted;
  $('#metric-resolved').textContent = metrics.resolved;
  $('#metric-rate').textContent = `${metrics.rescued_pct}%`;
  $('#metric-time').textContent = metrics.median_minutes_to_resolve === null ? '—' : metrics.median_minutes_to_resolve;
  $('#metric-cost').textContent = `₹${Number(metrics.cost_per_rescued_inr || 0).toFixed(2)}`;
  renderQueue();
  await syncChat();
}

$('#ndr-list').addEventListener('click', async (event) => {
  const start = event.target.closest('[data-start]');
  const open = event.target.closest('[data-conversation]');
  if (start) {
    try {
      const response = await api(`/api/ndr/${encodeURIComponent(start.dataset.start)}/start`, { method: 'POST' });
      await refresh();
      await openConversation(response.conversation_id);
    } catch (error) { alert(error.message); }
    return;
  }
  if (open) {
    await openConversation(open.dataset.conversation);
    return;
  }
  const row = event.target.closest('[data-awb]');
  if (row) {
    selectedNdr = events.find((item) => item.awb === row.dataset.awb);
    renderQueue();
  }
});
$('#search').addEventListener('input', renderQueue);
$('#reason-filter').addEventListener('change', renderQueue);
$('#status-filter').addEventListener('click', (event) => {
  const button = event.currentTarget;
  button.dataset.status = button.dataset.status === 'open' ? 'all' : 'open';
  button.innerHTML = `${button.dataset.status === 'open' ? 'Open NDRs' : 'All NDRs'} <span>⌄</span>`;
  renderQueue();
});
$('#refresh-button').onclick = () => refresh().catch((error) => alert(error.message));
$('#settings-button').onclick = () => {
  $('#tms-key').value = tmsKey;
  $('#ops-key').value = opsKey;
  $('#settings-dialog').showModal();
};
$('#settings-form').onsubmit = (event) => {
  if (event.submitter?.id !== 'save-settings') return;
  event.preventDefault();
  sessionStorage.setItem('tms_key', $('#tms-key').value.trim());
  sessionStorage.setItem('ops_key', $('#ops-key').value);
  opsKey = $('#ops-key').value;
  $('#settings-dialog').close();
  location.reload();
};
refresh().catch((error) => {
  $('#connection-label').textContent = 'Connection issue';
  $('#ndr-list').innerHTML = `<div class="empty"><p>${escapeText(error.message)}<br><br>Check the TMS key or ops access password in connection settings.</p></div>`;
});
setInterval(() => refresh().catch(() => {}), 60000);

$('#try-chat').onclick = async () => {
  try {
    const demo = await api('/api/demo/chat', {method:'POST'});
    location.assign('/chat.html?id=' + encodeURIComponent(demo.conversation_id));
  } catch (error) { alert(error.message); }
};

async function syncChat() {
  const id = activeConversation?.id;
  if (!id || document.hidden) return;
  const data = await api('/api/conversations/detail?id=' + encodeURIComponent(id));
  if (activeConversation?.id !== id || JSON.stringify(activeConversation) === JSON.stringify(data.conversation)) return;
  const draft = $('#chat-input').value;
  const editing = document.activeElement === $('#chat-input');
  renderConversation(data.conversation, data.timeline);
  $('#chat-input').value = draft;
  if (editing) $('#chat-input').focus();
}
setInterval(() => syncChat().catch(() => {}), 3000);
