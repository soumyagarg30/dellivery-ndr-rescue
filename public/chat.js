const query = new URLSearchParams(location.search);
const conversationId = query.get('id');
const body = document.querySelector('#chat-body');
let conversation;
let sending = false;
let revision = 0;
const form = document.querySelector('#chat-form');
const input = document.querySelector('#chat-input');
const statusLine = document.querySelector('#customer-status');

function escapeText(value = '') {
  const node = document.createElement('span');
  node.textContent = String(value);
  return node.innerHTML;
}

function render() {
  body.innerHTML = (conversation.messages || []).map((message) => {
    const role = message.role === 'customer' ? 'customer' : message.role === 'human' ? 'human' : 'agent';
    return `<div class="bubble ${role}">${escapeText(message.text)}<time>${new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit' }).format(new Date(message.at))}</time></div>`;
  }).join('');
  body.scrollTop = body.scrollHeight;
  document.querySelector('#shipment-id').textContent = `Shipment · ${conversation.awb}`;
  const closed = conversation.status === 'resolved' || conversation.closed_by_agent;
  document.querySelector('#customer-status').textContent = closed ? 'This conversation is closed.' : '';
  document.querySelector('#customer-status').classList.toggle('closed', closed);
  document.querySelector('#chat-input').disabled = closed;
  form.querySelector('button').disabled = closed || sending;
}

async function load() {
  if (!conversationId) throw new Error('This chat link is incomplete.');
  const current = ++revision;
  const response = await fetch(`/api/chat/${encodeURIComponent(conversationId)}`);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Unable to load chat.');
  if (current !== revision) return;
  if (JSON.stringify(conversation) === JSON.stringify(data.conversation)) return;
  conversation = data.conversation;
  render();
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const text = input.value.trim();
  if (!text || sending || !conversation || input.disabled) return;
  sending = true;
  revision++;
  form.querySelector('button').disabled = true;
  statusLine.textContent = 'Sending…';
  try {
    const response = await fetch('/api/chat/' + encodeURIComponent(conversationId) + '/messages', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text })
    });
    if (!response.ok) throw new Error('Unable to send. Check the chat before retrying.');
    if (input.value.trim() === text) input.value = '';
    statusLine.textContent = '';
    await load();
  } catch (error) {
    statusLine.textContent = error.message;
  } finally {
    sending = false;
    form.querySelector('button').disabled = input.disabled;
    if (!input.disabled) input.focus();
  }
});

load().then(() => {
  setInterval(async () => {
    if (sending || document.hidden || input.disabled) return;
    try { await load(); }
    catch { statusLine.textContent = 'Connection lost. Reconnecting…'; }
  }, 3000);
}).catch((error) => {
  body.textContent = error.message;
  form.hidden = true;
});
