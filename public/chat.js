const query = new URLSearchParams(location.search);
const conversationId = query.get('id');
const body = document.querySelector('#chat-body');
let conversation;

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
  document.querySelector('.customer-composer button').disabled = closed;
}

async function load() {
  if (!conversationId) throw new Error('This chat link is incomplete.');
  const response = await fetch(`/api/chat/${encodeURIComponent(conversationId)}`);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Unable to load chat.');
  conversation = data.conversation;
  render();
}

document.querySelector('#chat-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = document.querySelector('#chat-input');
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  try {
    const response = await fetch(`/api/chat/${encodeURIComponent(conversationId)}/messages`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Message could not be sent.');
    await load();
  } catch (error) {
    document.querySelector('#customer-status').textContent = error.message;
  }
});

load().catch((error) => {
  body.innerHTML = `<div class="chat-error">${escapeText(error.message)}</div>`;
  document.querySelector('#chat-form').hidden = true;
});
