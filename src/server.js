const http = require('node:http');
const voice = require('./voice');
const clips = require('./clips');
const recovery = require('./recovery');
const deviceSlot = require('../public/device');
const {policyFor,costPerChange} = require('./policy');
const {interpret,applySuggestion} = require('./understand');
const local = require('./local-model');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { TmsClient, TmsError } = require('./tms');
const { addressField, recoverLandmark, effectiveDayOffset, localDate, formatSlot, actionKey, classify, copyFor, detectLanguage, positive } = require('./agent');
const { state, save, addTimeline, batch } = require('./store');

const PORT = Number(process.env.PORT || 3000);
const publicDesk = process.env.PUBLIC_DEMO==='true' && !!process.env.OPS_PASSWORD && process.env.LOCAL_PILOT!=='true';
const EVAL_ENABLED = process.env.EVAL_ENABLED === 'true';
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const DEMO_NDRS = [
  { awb: 'DEMO10001', ndr_id: 'DEMO-NDR-01', brand: 'Wakefit', reason_code: 'CUSTOMER_NOT_REACHABLE', attempt_no: 1, payment_mode: 'COD', customer: { name: 'Demo Customer', preferred_language: 'en' }, address: { city: 'Bengaluru', pincode: '560001' } },
  { awb: 'DEMO10002', ndr_id: 'DEMO-NDR-02', brand: 'Plum', reason_code: 'ADDRESS_ISSUE', attempt_no: 1, payment_mode: 'COD', customer: { name: 'Demo Customer', preferred_language: 'hi' }, address: { city: 'Delhi', pincode: '110001' } },
  { awb: 'DEMO10003', ndr_id: 'DEMO-NDR-03', brand: 'boAt', reason_code: 'COD_NOT_READY', attempt_no: 1, payment_mode: 'COD', customer: { name: 'Demo Customer', preferred_language: 'hinglish' }, address: { city: 'Mumbai', pincode: '400001' } },
  { awb: 'DEMO10004', ndr_id: 'DEMO-NDR-04', brand: 'Bewakoof', reason_code: 'CUSTOMER_REFUSED', attempt_no: 1, payment_mode: 'COD', customer: { name: 'Demo Customer', preferred_language: 'ta' }, address: { city: 'Chennai', pincode: '600001' } },
  { awb: 'DEMO10005', ndr_id: 'DEMO-NDR-05', brand: 'Mamaearth', reason_code: 'FUTURE_DELIVERY_REQUESTED', attempt_no: 1, payment_mode: 'COD', customer: { name: 'Demo Customer', preferred_language: 'en' }, address: { city: 'Pune', pincode: '411001' } }
];

let ndrCache = { at: 0, status: '', keyHash: '', data: [] };
const reminderTimers = new Map();

function log(event, fields = {}) {
  const safeFields = { ...fields };
  if (safeFields.awb) safeFields.awb = `***${String(safeFields.awb).slice(-4)}`;
  process.stdout.write(`${JSON.stringify({ at: new Date().toISOString(), event, ...safeFields })}\n`);
}

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 1_000_000) {
        reject(new Error('Request body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try { resolve(JSON.parse(data)); } catch { reject(new Error('Invalid JSON body')); }
    });
    req.on('error', reject);
  });
}

function clientFor(req, override) {
  const key = override || req?.headers['x-tms-api-key'] || process.env.TMS_API_KEY;
  return key ? new TmsClient(String(key)) : null;
}

function constantTimeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function getNdr(row) {
  if (row?.ndr) return row.ndr;
  if (row?.data?.ndr) return row.data.ndr;
  return row?.data || row;
}

function addMessage(conversation, role, text) {
  const message = { id: crypto.randomUUID(), role, text, at: new Date().toISOString() };
  conversation.messages.push(message);
  addTimeline(conversation.awb, `message.${role}`, { conversation_id: conversation.id, text });
  save();
  return message;
}

const sandboxCalls=process.env.LOCAL_PILOT==='true' ||
  (process.env.TMS_BASE_URL || 'https://d2fx6o52qv8n2b.cloudfront.net').replace(/\/+$/,'')==='https://d2fx6o52qv8n2b.cloudfront.net';
const reminderDelay=Number(process.env.REMINDER_DELAY_MS || 4 * 60 * 60 * 1000);
function callInfo(c) {
  const blocked=suppressed(c.ndr)||c.closed_by_agent||c.outcome||c.eval_mode||c.status==='resolved';
  const busy=voice.active(c.id);
  const can_call=!blocked&&!busy&&voice.eligible(c);
  const can_test_call=!blocked&&!busy&&(!!c.visitor || (sandboxCalls&&c.key_source==='server'));
  const reminder_due=reminderTimers.has(c.id)?Date.parse(c.created_at)+reminderDelay:null;
  const reason=blocked?'Conversation closed':busy?'Call in progress':c.voice_attempted?'Follow-up call already attempted':
    c.human_takeover?'Human support active':c.messages.some(m=>m.role==='customer')?'Customer replied':
    can_call?'Eligible for one follow-up call':reminder_due?'Waiting for a reply':'No reminder scheduled';
  return {can_call,can_test_call,reminder_due,call_reason:reason};
}
function scheduleReminder(conversation) {
  if (conversation.messages.some(message => message.role === 'customer')) return;
  clearReminder(conversation);
  const delay = reminderDelay;
  if (!Number.isFinite(delay) || delay < 0) return;
  const timer = setTimeout(() => {
    reminderTimers.delete(conversation.id);
    dueReminders.add(conversation);
    if (dueReminders.size === 1) setTimeout(flushReminders, 25).unref();
  }, Math.max(0, Date.parse(conversation.created_at) + delay - Date.now()));
  timer.unref();
  reminderTimers.set(conversation.id, timer);
}

// A page of shipments can become due together. Persist the group once.
const dueReminders = new Set();
function flushReminders() {
  if (!dueReminders.size) return;
  batch(() => {
    for (const conversation of dueReminders) {
      if (conversation.status !== 'active' || conversation.human_takeover ||
          conversation.reminder_sent || suppressed(conversation.ndr) ||
          conversation.messages.some(message => message.role === 'customer')) continue;
      addMessage(conversation, 'agent', copyFor(conversation.language).reminder);
      conversation.reminder_sent = true;
      conversation.status = 'needs_ops';
      addTimeline(conversation.awb, 'reminder.sent', { conversation_id: conversation.id });
      log('reminder.sent', { awb: conversation.awb });
    }
    dueReminders.clear();
  });
}

function clearReminder(conversation) {
  dueReminders.delete(conversation);
  const timer = reminderTimers.get(conversation.id);
  if (timer) clearTimeout(timer);
  reminderTimers.delete(conversation.id);
}

function customerKey(ndr) {
  const digits = String(ndr.customer?.phone || '').replace(/\D/g,'');
  if (digits.length < 10) return null;
  return 'phone:' + crypto.createHash('sha256').update(digits.slice(-10)).digest('hex');
}
function suppressed(ndr) {
  return Boolean(state.optOuts[ndr.awb] || state.optOuts[customerKey(ndr)]);
}

const pilotIds = process.env.LOCAL_PILOT === 'true'
  ? new Set(JSON.parse(fs.readFileSync(path.join(process.env.DATA_DIR,'pilot-ids.json'),'utf8'))) : null;
function deskChats() {
  return [...byAwb.values()].filter(c => !c.visitor && !c.eval_mode && (!automated || c.key_source === 'server') &&
    (!pilotIds || pilotIds.has(c.awb)));
}
const automated = Boolean(process.env.TMS_API_KEY) && process.env.AUTO_INGEST !== 'false';
const feed = {running:false, last_success:null, failed:false};
const byAwb = new Map(Object.values(state.conversations).map(c => [c.awb,c]));
function ingest(rows) {
  const fresh = rows.filter(row => row?.awb && row.reason_code && !suppressed(row) && !byAwb.has(row.awb));
  if (!fresh.length) return;
  batch(() => {
    for (const row of fresh) {
      if (byAwb.has(row.awb)) continue;
      addTimeline(row.awb,'ndr.received',{reason_code:row.reason_code,attempted_at:row.attempted_at});
      createConversation(row,{tmsKey:process.env.TMS_API_KEY});
    }
  });
}
async function poll() {
  feed.running = true;
  try {
    await clientFor(null).listNdr({onPage:ingest});
    feed.last_success = new Date().toISOString();
    feed.failed = false;
  } catch {
    feed.failed = true;
    log('feed.failed');
  } finally {
    feed.running = false;
    setTimeout(poll,Math.max(30000,Number(process.env.POLL_INTERVAL_MS) || 120000)).unref();
  }
}

function createConversation(ndr, { tmsKey, evalMode = false } = {}) {
  if (suppressed(ndr)) throw new Error('This customer has opted out');
  const existing = byAwb.get(ndr.awb);
  if (existing) {
    if (existing.eval_mode !== evalMode || (existing.key_source === 'session' && existing.tms_api_key !== tmsKey)) throw Error('Different session');
    return existing;
  }
  const policy = policyFor(ndr.brand);
  const preferred = detectLanguage('', ndr.customer?.preferred_language || ndr.language || 'en');
  const language = policy.languages.includes(preferred) ? preferred : policy.languages[0];
  const copy = copyFor(language);
  const reason = copy.greeting[ndr.reason_code] ? ndr.reason_code : 'CUSTOMER_NOT_REACHABLE';
  const conversation = {
    id: crypto.randomUUID(),
    awb: ndr.awb,
    ndr: getNdr(ndr),
    language,
    status: 'active',
    human_takeover: false,
    eval_mode: evalMode,
    key_source: !tmsKey ? 'demo' : !evalMode && tmsKey === process.env.TMS_API_KEY ? 'server' : 'session',
    tms_api_key: tmsKey || null,
    pendingAction: null,
    pendingPayload: null,
    reminder_sent: false,
    created_at: new Date().toISOString(),
    resolved_at: null,
    outcome: null,
    messages: []
  };
  state.conversations[conversation.id] = conversation;
  byAwb.set(ndr.awb,conversation);
  addTimeline(conversation.awb, 'conversation.started', { conversation_id: conversation.id, reason_code: ndr.reason_code });
  const hello = {en:'Hi! ',hi:'नमस्ते! ',ta:'வணக்கம்! ',hinglish:'Namaste! '};
  const greeting = reason === 'COD_NOT_READY' && !policy.actions.includes('prepaid') ? copy.askSlot : copy.greeting[reason];
  addMessage(conversation, 'agent', (policy.tone === 'friendly' ? hello[language] : '') + greeting);
  scheduleReminder(conversation);
  log('conversation.started', { awb: conversation.awb, reason_code: reason });
  return conversation;
}

function findConversation(id) {
  const conversation = state.conversations[id];
  if (!conversation) return null;
  return conversation;
}

async function writeAction(conversation, action, payload) {
  const tms = conversation.key_source === 'demo' ? null :
    conversation.key_source === 'server' ? clientFor(null) : new TmsClient(conversation.tms_api_key);
  if (!tms && conversation.key_source !== 'demo') throw Error('Missing credentials');
  if (action === 'address_update') {
    if (tms) {
      const result = await tms.checkPincode(payload.pincode);
      const serviceable = result.serviceable ?? result.is_serviceable ?? result.data?.serviceable ?? result.data?.is_serviceable;
      addTimeline(conversation.awb,'pincode.checked',{serviceable:serviceable === true});
      if (serviceable !== true) {
        conversation.addressDraft = {line1:payload.line1,landmark:payload.landmark};
        conversation.pendingAction = null;
        conversation.pendingPayload = null;
        addTimeline(conversation.awb, 'address.rejected', { conversation_id: conversation.id, reason: 'pincode_not_serviceable' });
        return { rejected: true };
      }
    }
  }
  const reservationId = `${conversation.awb}:${action}`;
  let reservation = state.writeReservations[reservationId];
  if (reservation && JSON.stringify(reservation.payload) !== JSON.stringify(payload)) {
    throw new Error('A different write is already reserved for this shipment and action');
  }
  if (reservation?.status === 'complete') {
    conversation.pendingAction = null;
    conversation.pendingPayload = null;
    conversation.outcome = action;
    conversation.status = 'resolved';
    conversation.resolved_at ||= reservation.completed_at;
    clearReminder(conversation);
    return { rejected: false, duplicate: true };
  }
  const key = reservation?.idempotency_key || actionKey(conversation.awb, action, payload);
  reservation ||= { idempotency_key: key, payload, status: 'pending', created_at: new Date().toISOString() };
  state.writeReservations[reservationId] = reservation;
  save();
  if (pilotIds && !pilotIds.has(conversation.awb)) throw Error('Shipment outside pilot');
  if (tms) {
    await tms.write(conversation.awb, action, payload, key);
  }
  reservation.status = 'complete';
  reservation.completed_at = new Date().toISOString();
  conversation.pendingAction = null;
  conversation.pendingPayload = null;
  conversation.outcome = action;
  conversation.status = 'resolved';
  conversation.resolved_at = new Date().toISOString();
  clearReminder(conversation);
  addTimeline(conversation.awb, `tms.${action}`, { conversation_id: conversation.id, idempotency_key: key });
  save();
  log('tms.write.completed', { awb: conversation.awb, action });
  return { rejected: false };
}

const turns = new Map();
function respondToMessage(conversation,text,hint,spoken=false) {
  const previous = turns.get(conversation.id) || Promise.resolve();
  const next = previous.catch(() => {}).then(() => handleTurn(conversation,text,hint,spoken));
  turns.set(conversation.id,next);
  return next.finally(() => {
    if (turns.get(conversation.id) === next) turns.delete(conversation.id);
  });
}

async function handleTurn(conversation, text, hint, spoken) {
  if (suppressed(conversation.ndr)) return [];
  voice.finish(conversation,'ended');
  let decision = classify(text, conversation);
  // A voice transcript may propose a change, but approval must be typed or tapped.
  if(spoken && decision.type==='confirm'){
    decision={...decision,type:'propose',summary:conversation.pendingSummary};
  }
  const canInfer = !conversation.human_takeover && !decision.offTopic &&
    (decision.type==='redirect' || (decision.type==='ask_slot' && text.split(/\s+/).length>2));
  if (decision.type !== 'stop' && (conversation.status === 'resolved' || conversation.closed_by_agent)) return [];
  const language = detectLanguage(text, conversation.language);
  conversation.language = language;
  const copy = copyFor(language);
  if (suppressed(conversation.ndr)) return [];
  let interpretation;
  clearReminder(conversation);
  if (canInfer) {
    interpretation = await interpret(text,conversation,conversation.eval_mode && process.env.EVAL_AI!=='true' ? {} : process.env);
    if (suppressed(conversation.ndr)) return [];
    // The browser is untrusted. Only use a time window as a suggestion.
    if ((!interpretation || interpretation.intent==='unknown') && !conversation.eval_mode &&
        !conversation.addressDraft && !conversation.pendingAction &&
        ['morning','afternoon','evening'].includes(hint) && deviceSlot.words(text).length>=2) {
      interpretation={intent:'schedule',slot:hint,day:'unknown',model:'On-device suggestion',inputTokens:0,outputTokens:0};
    }
    if (interpretation && !conversation.human_takeover) {
      decision = applySuggestion(interpretation,text,conversation,decision);
      addTimeline(conversation.awb,'model.classified',interpretation);
    }
  }
  if (decision.type === 'redirect' && !decision.offTopic) {
    conversation.misses = (conversation.misses || 0) + 1;
    if (conversation.misses === 2) {
      const examples = {
        en:'I’m missing a detail. Try “tomorrow morning”, “wrong address” or “talk to a person”.',
        hi:'कुछ समझ नहीं आया। “कल सुबह”, “गलत पता” या “एजेंट से बात करें” लिखें।',
        hinglish:'Samajh nahi aaya. “Kal subah”, “pata galat hai” ya “agent se baat” likhein.',
        ta:'புரியவில்லை. “நாளை காலை”, “முகவரி தவறு” அல்லது “உதவியாளரிடம் பேச வேண்டும்” என எழுதவும்.'
      };
      decision = {type:'redirect', prompt:examples[language]};
    } else if (conversation.misses >= 3) decision = {type:'handoff'};
  } else conversation.misses = 0;
  if (['redirect','no_promise','greeting'].includes(decision.type)) {
    if (conversation.pendingAction==='reattempt') conversation.slotDraft={...conversation.pendingPayload};
    if (conversation.pendingAction==='address_update') conversation.addressDraft={...conversation.pendingPayload};
  }
  if (decision.type !== 'confirm') {
    conversation.pendingAction = conversation.pendingPayload = conversation.pendingSummary = null;
  }
  clearReminder(conversation);
  if (conversation.reminder_sent && !conversation.human_takeover) conversation.status = 'active';
  if(spoken)addTimeline(conversation.awb,'voice.transcript_reviewed',{conversation_id:conversation.id});
  addMessage(conversation, 'customer', text);
  log('message.received', { awb: conversation.awb, characters: text.length });
  if (conversation.human_takeover && decision.type !== 'stop') {
    addTimeline(conversation.awb, 'human.message.received', { conversation_id: conversation.id });
    return [];
  }
  const policy = policyFor(conversation.ndr.brand);
  if (decision.type !== 'stop' && decision.type !== 'abuse' &&
      (!policy.languages.includes(language) || (decision.action && !policy.actions.includes(decision.action)))) {
    conversation.pendingAction = conversation.pendingPayload = null;
    decision = {type:'handoff'};
  }
  let reply;
  conversation.last_model = interpretation?.intent && interpretation.intent!=='unknown' ? interpretation.model : null;
  try {
    switch (decision.type) {
      case 'clarify':
        reply = decision.prompt;
        break;
      case 'greeting':
        reply = copy.greeting[conversation.ndr.reason_code] || copy.redirect;
        break;
      case 'handoff':
        conversation.status = 'needs_ops';
        conversation.human_takeover = true;
        addTimeline(conversation.awb, 'human.requested', { conversation_id: conversation.id });
        reply = copy.takeover;
        break;
      case 'revise':
        reply = copy.redirect;
        break;
      case 'stop': {
        clips.purge(conversation.id);
        const record = {at:new Date().toISOString(), conversation_id:conversation.id};
        state.optOuts[conversation.awb] = record;
        const contact = customerKey(conversation.ndr);
        if (contact) state.optOuts[contact] = record;
        for (const other of byAwb.values()) {
          if (other !== conversation && suppressed(other.ndr) && !other.closed_by_agent) {
            clips.purge(other.id);
            voice.finish(other,'ended');
            clearReminder(other);
            other.closed_by_agent = true;
            addTimeline(other.awb,'contact.suppressed');
          }
        }
        save();
        await writeAction(conversation, 'opt_out', {});
        conversation.opt_out_acknowledged = true;
        reply = null;
        break;
      }
      case 'abuse':
        conversation.status = 'needs_ops';
        conversation.human_takeover = true;
        conversation.closed_by_agent = true;
        conversation.resolved_at = new Date().toISOString();
        clearReminder(conversation);
        addTimeline(conversation.awb, 'conversation.closed_politely', { conversation_id: conversation.id, reason: 'abuse' });
        reply = copy.abuse;
        break;
      case 'no_promise':
        reply = copy.noPromise;
        break;
      case 'ask_address':
        reply = decision.prompt || copy.askAddress;
        break;
      case 'ask_slot':
        reply = decision.prompt || copy.askSlot;
        break;
      case 'redirect':
        reply = decision.prompt || copy.redirect;
        break;
      case 'propose':
        conversation.slotDraft = conversation.addressDraft = null;
        conversation.pendingAction = decision.action;
        conversation.pendingPayload = decision.payload;
        conversation.pendingSummary = decision.summary;
        addTimeline(conversation.awb, 'outcome.proposed', { conversation_id: conversation.id, action: decision.action });
        reply = copy.confirm(decision.summary);
        break;
      case 'confirm': {
        if (decision.action === 'reattempt' && ![0,1,2,3].some(i => effectiveDayOffset(i) === i && localDate(i) === decision.payload.date)) {
          conversation.pendingAction = conversation.pendingPayload = null;
          reply = copy.askSlot;
          break;
        }
        const result = await writeAction(conversation, decision.action, decision.payload);
        if (result.rejected) {
          reply = copy.unavailable;
          break;
        }
        reply = decision.action === 'rto' ? copy.refused : decision.action === 'prepaid' ? copy.prepaid : copy.saved(conversation.pendingSummary || decision.action);
        break;
      }
      default:
        reply = copy.redirect;
    }
  } catch (error) {
    conversation.status = 'needs_ops';
    conversation.human_takeover = true;
    addTimeline(conversation.awb, 'tms.write.failed', { conversation_id: conversation.id, action: decision.action || decision.type });
    log('tms.operation.failed', { awb: conversation.awb, status: error instanceof TmsError ? error.status : 0 });
    reply = copy.error;
  }
  if (suppressed(conversation.ndr)) return [];
  if (local.model && !interpretation && reply && !conversation.eval_mode && !conversation.human_takeover &&
      (decision.type !== 'propose' || conversation.pendingAction === 'reattempt')) {
    const generated = await local.question(text,conversation,decision);
    if (suppressed(conversation.ndr) || conversation.human_takeover) return [];
    if (generated) {
      reply = generated.text;
      addTimeline(conversation.awb,'model.question',{model:generated.model,task:generated.task});
      conversation.last_model = generated.model;
    }
  }
  if (reply && decision.notice) reply = decision.notice + ' ' + reply;
  if (reply) addMessage(conversation, 'agent', reply);
  save();
  return reply ? [{ text: reply }] : [];
}

// A visitor capability only controls five generated chats. It never selects a TMS client.
const visitorKey=token=>crypto.createHash('sha256').update(token).digest('hex');
function visitChats(token){
  if(!token || !/^[a-f0-9]{64}$/.test(token))return [];
  const owner=visitorKey(token);
  return [...byAwb.values()].filter(c=>c.visitor===owner && c.key_source==='demo' && !c.eval_mode);
}
function createVisit(){
  const token=crypto.randomBytes(32).toString('hex');
  const owner=visitorKey(token);
  batch(()=>{
    DEMO_NDRS.forEach((row,i)=>{
      const awb='VISIT-'+crypto.randomBytes(8).toString('hex').toUpperCase()+'-'+(i+1);
      const ndr={...row,awb,ndr_id:awb,customer:{...row.customer,name:['Anika','Rohan','Maya','Karthik','Sara'][i]}};
      addTimeline(awb,'demo.started',{reason_code:row.reason_code});
      const c=createConversation(ndr);
      c.visitor=owner;
    });
  });
  return token;
}
function expireVisits(){
  let changed=false;
  for(const c of byAwb.values()){
    if(!c.visitor || Date.now()-Date.parse(c.created_at)<24*3600000 || turns.has(c.id) || voice.active(c.id))continue;
    clearReminder(c);
    clips.purge(c.id);
    byAwb.delete(c.awb);
    delete state.conversations[c.id];
    delete state.timelines[c.awb];
    delete state.optOuts[c.awb];
    for(const key of Object.keys(state.writeReservations))if(key.startsWith(c.awb+':'))delete state.writeReservations[key];
    changed=true;
  }
  if(changed)save();
}
if(publicDesk)setInterval(expireVisits,15*60000).unref();
async function serve(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const pathname = decodeURIComponent(url.pathname);
  const visitorToken=publicDesk && req.headers['x-demo-desk'];
  if(publicDesk && pathname==='/api/demo/desk' && req.method==='POST'){
    if(req.headers['x-demo-start']!=='1')return json(res,400,{error:'Invalid demo request'});
    if(visitChats(visitorToken).length)return json(res,200,{token:visitorToken});
    if([...byAwb.values()].filter(c=>c.visitor).length>=1000)
      return json(res,429,{error:'Demo capacity reached. Please try again later.'});
    return json(res,200,{token:createVisit()});
  }
  const visit=visitorToken ? visitChats(visitorToken) : null;
  if(visit){
    if(!visit.length)return json(res,410,{error:'Demo expired. Reload to start a new desk.'});
    const item=pathname.match(/^\/api\/conversations\/([^/]+)\/(voice|reply|takeover|resume)$/);
    const detail=pathname==='/api/conversations/detail' && req.method==='GET';
    const read=req.method==='GET' && ['/api/ndr','/api/conversations','/api/metrics'].includes(pathname);
    const id=detail?url.searchParams.get('id'):item?.[1];
    if(!read && !((item || detail) && visit.some(c=>c.id===id)))return json(res,403,{error:'Outside this demo'});
    if(pathname==='/api/ndr')return json(res,200,{source:'visitor',events:visit.map(c=>c.ndr)});
  }
  const isEvalRoute = pathname.startsWith('/api/eval/');
  const publicDemo = process.env.PUBLIC_DEMO === 'true' && !pilotIds &&
    pathname === '/api/demo/chat' && req.method === 'POST';
  const isWebhook = pathname === '/api/webhooks/tms';
  const isCustomerChat = pathname.startsWith('/api/chat/');
  if (pathname.startsWith('/api/') && !isEvalRoute && !isWebhook && !isCustomerChat && !publicDemo && !visit && process.env.OPS_PASSWORD
      && !constantTimeEqual(req.headers['x-ops-password'] || '', process.env.OPS_PASSWORD)) {
    return json(res, 401, { error: 'Operations access is required' });
  }
  if (process.env.NODE_ENV === 'production' && !process.env.OPS_PASSWORD) {
    return json(res, 503, { error: 'Configure OPS_PASSWORD before exposing the operations console' });
  }
  if (req.method === 'GET' && pathname === '/health') {
    res.setHeader('Access-Control-Allow-Origin','https://soumyagarg30.github.io');
    const health = {ok:true,version:process.env.RENDER_GIT_COMMIT?.slice(0,7)};
    // Expose readiness without publishing shipment records or operator metrics.
    if (automated && !pilotIds) {
      health.intake = feed.failed ? 'retrying' : !feed.last_success ? 'syncing' :
        deskChats().some(c=>c.key_source==='server') ? 'ready' : 'empty';
    }
    return json(res,200,health);
  }
  const recoveryEnabled = Boolean(automated && !pilotIds && process.env.OPS_PASSWORD);
  if (pathname === '/api/desk-backup' && recoveryEnabled) {
    if(!feed.last_success)return json(res,409,{error:'Wait for the first full sync.'});
    if(req.method==='GET') {
      const data=recovery.snapshot(deskChats(),state);
      const backup=recovery.seal(data);
      if(backup.length>900000)return json(res,413,{error:'Backup exceeds this pilot’s size limit.'});
      return json(res,200,{backup,at:data.at,count:data.rows.length});
    }
    if(req.method==='POST'){
      const body=await readBody(req);
      let data;
      try {data=recovery.open(body.backup);}
      catch {return json(res,400,{error:'This backup does not match the current desk credentials.'});}
      if(turns.size)return json(res,409,{error:'A conversation is updating. Try again shortly.'});
      const restored=recovery.restore(data,deskChats(),state,c=>{
        clearReminder(c);
        voice.finish(c,'ended');
      },suppressed);
      save();
      return json(res,200,{restored});
    }
  }
  if (req.method === 'GET' && pathname === '/api/metrics') {
    const conversations = visit || deskChats();
      const resolved = conversations.filter((c) => ['reattempt', 'address_update', 'prepaid'].includes(c.outcome));
    const durations = resolved.map((c) => new Date(c.resolved_at) - new Date(c.created_at)).filter(Number.isFinite);
      durations.sort((a, b) => a - b);
      const middle = Math.floor(durations.length / 2);
      const minutes = durations.length ? (durations.length % 2 ? durations[middle] : (durations[middle - 1] + durations[middle]) / 2) / 60000 : 0;
    return json(res, 200, {
      model: local.model || (process.env.OPENAI_API_KEY ? (process.env.OPENAI_MODEL || 'gpt-4.1-mini') : null),
      recovery_enabled:!visit && recoveryEnabled,
      contacted: conversations.length,
      resolved: resolved.length,
      confirmed_cod_shipments:new Set(resolved.filter(c=>c.ndr.payment_mode==='COD').map(c=>c.awb)).size,
      rescued_pct: conversations.length ? Math.round(resolved.length / conversations.length * 100) : 0,
      median_minutes_to_resolve: durations.length ? Math.round(minutes) : null,
      needs_ops: conversations.filter((c) => c.status === 'needs_ops').length,
      cost_per_rescued_inr: costPerChange(conversations,state.timelines,resolved.length)
    });
  }
  if (req.method === 'POST' && pathname === '/api/demo/chat') {
    if (pilotIds) {
      const shipments = deskChats().filter(c => !c.closed_by_agent && !suppressed(c.ndr) && !c.outcome)
        .map(c => ({id:c.id,awb:c.awb,brand:c.ndr.brand,city:c.ndr.address?.city,
          language:c.language,reason:c.ndr.reason_code,started:c.messages.some(m=>m.role==='customer')}));
      return json(res,200,{shipments,total:pilotIds.size});
    }
    if (!publicDemo && clientFor(req)) return json(res, 404, {error:'Demo unavailable'});
    if (publicDemo && [...byAwb.values()].filter(c=>c.key_source==='demo' && !c.visitor).length >= 1000) return json(res,429,{error:'Demo capacity reached'});
    const request = await readBody(req);
    const template = DEMO_NDRS.find(row=>row.reason_code===request?.reason) || DEMO_NDRS[0];
    const preferred_language = ['en','hi','hinglish','ta'].includes(request?.language) ? request.language : 'en';
    const ndr = {...template, customer:{...template.customer,preferred_language}, awb:'DEMO-' + crypto.randomUUID().slice(0,12), brand:'Chatbot demo'};
    const conversation = createConversation(ndr);
    return json(res, 200, {conversation_id:conversation.id});
  }
  if (req.method === 'GET' && pathname === '/api/ndr') {
    const status = url.searchParams.get('status') || 'open';
    const tms = clientFor(req);
    if (automated && tms?.apiKey === process.env.TMS_API_KEY && status === 'open') {
      const events = deskChats().filter(c => c.key_source === 'server').map(c=>c.ndr);
      return json(res,200,{events,source:process.env.LOCAL_PILOT === 'true' ? 'pilot' : 'tms',feed});
    }
    if (tms) {
      const keyHash = crypto.createHash('sha256').update(tms.apiKey).digest('hex');
      if (Date.now() - ndrCache.at > 120000 || ndrCache.status !== status || ndrCache.keyHash !== keyHash) {
        ndrCache = { at: Date.now(), status, keyHash, data: await tms.listNdr({ status }) };
      }
      return json(res, 200, { events: ndrCache.data, source: 'tms' });
    }
    const demos = Object.values(state.conversations).filter(c => c.key_source === 'demo' && c.awb.startsWith('DEMO-'));
    return json(res, 200, { events: [...demos.reverse().map(c => c.ndr), ...DEMO_NDRS], source: 'demo' });
  }
  if (req.method === 'GET' && pathname === '/api/conversations') {
    const conversations = (visit || deskChats()).map(({ tms_api_key, ...item }) => item).sort((a, b) => b.created_at.localeCompare(a.created_at));
    return json(res, 200, { conversations });
  }
  if (req.method === 'GET' && pathname === '/api/conversations/detail') {
    const id = url.searchParams.get('id');
    const conversation = findConversation(id);
    if (!conversation) return json(res, 404, { error: 'Conversation not found' });
    return json(res, 200, { conversation: { ...conversation, ...callInfo(conversation), tms_api_key: undefined }, timeline: state.timelines[conversation.awb] || [] });
  }
  const notePath=pathname.match(/^\/api\/chat\/([^/]+)\/notes(?:\/([a-f0-9-]+))?$/);
  if(notePath){
    const data=req.method==='POST'?await readBody(req):null;
    const c=findConversation(notePath[1]);
    if(!c || c.eval_mode || suppressed(c.ndr))return json(res,404,{error:'Unavailable'});
    if(req.method==='GET'){
      const clip=clips.get(c.id,notePath[2]);
      if(!clip)return json(res,404,{error:'Voice note expired'});
      res.writeHead(200,{'Content-Type':clip.type,'Content-Length':clip.bytes.length,
        'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
      return res.end(clip.bytes);
    }
    if(req.method!=='POST'||notePath[2]||c.closed_by_agent||c.outcome||turns.has(c.id)||voice.active(c.id))
      return json(res,409,{error:'Voice recording unavailable right now.'});
    const clip=clips.put(c,data);
    if(!clip)return json(res,400,{error:'Recording unsupported or voice-note limit reached. Use text instead.'});
    clearReminder(c);
    c.pendingAction=c.pendingPayload=c.pendingSummary=null;
    batch(()=>{
      const message=addMessage(c,'customer','Voice note');
      message.clip=clip;
      if(c.key_source!=='demo' || c.visitor){
        c.human_takeover=true;
        c.status='needs_ops';
      }
      addTimeline(c.awb,'voice.note_received',{conversation_id:c.id});
      addMessage(c,'agent',c.key_source==='demo' && !c.visitor?'Practice recording only. Type your request to continue.':
        ({hi:'आपका वॉइस मैसेज टीम के लिए दर्ज है।',ta:'உங்கள் குரல் செய்தி குழுவுக்கு அனுப்பப்பட்டது.',hinglish:'Voice note team ko bhej diya hai.'})[c.language] || 'Your voice note is with the delivery team for review.');
    });
    return json(res,200,{ok:true});
  }
  const voicePath = pathname.match(/^\/api\/(chat|conversations)\/([^/]+)\/voice$/);
  if (voicePath && ['GET','POST'].includes(req.method)) {
    const body = req.method==='POST' ? await readBody(req) : null;
    const c = findConversation(voicePath[2]);
    if (!c || c.eval_mode || suppressed(c.ndr) || c.closed_by_agent || c.outcome)
      return json(res,404,{error:'Call unavailable'});
    const result = voice.signal(c,voicePath[1]==='conversations',body,addTimeline,sandboxCalls || !!visit);
    return json(res,result.error?409:200,result);
  }
  const customerChat = pathname.match(/^\/api\/chat\/([^/]+)$/);
  if (customerChat && req.method === 'GET') {
    const conversation = findConversation(customerChat[1]);
    if (!conversation || conversation.eval_mode) return json(res, 404, { error: 'Conversation not found' });
    const recovered = recoverLandmark(conversation);
    return json(res, 200, { conversation: { id: conversation.id, ringing:voice.ringing(conversation.id), awb: conversation.awb, language: conversation.language, status: conversation.status, closed_by_agent: Boolean(conversation.closed_by_agent || suppressed(conversation.ndr)),
      days: [0,1,2,3].filter(i => effectiveDayOffset(i) === i).map(i => ({
        date: localDate(i), options: ['morning','afternoon','evening'].map(slot => formatSlot(conversation.language,i,slot))
      })),
      visitor:!!conversation.visitor, brand:conversation.ndr.brand, pilot:Boolean(pilotIds?.has(conversation.awb)),
      landmark_recovered: Boolean(recovered), address_field: recovered ? 'pin' : addressField(conversation.addressDraft),
      local_model: local.model, last_model:conversation.last_model,
      outcome: conversation.outcome, summary: conversation.outcome ? conversation.pendingSummary : null,
      pending: Boolean(conversation.pendingAction), human: conversation.human_takeover,
      allowed:policyFor(conversation.ndr.brand).actions, reason: conversation.ndr.reason_code, demo: process.env.LOCAL_PILOT === 'true' || conversation.key_source === 'demo', messages: conversation.messages } });
  }
  const customerMessage = pathname.match(/^\/api\/chat\/([^/]+)\/messages$/);
  if (customerMessage && req.method === 'POST') {
    const conversation = findConversation(customerMessage[1]);
    if (!conversation || conversation.eval_mode) return json(res, 404, { error: 'Conversation not found' });
    const body = await readBody(req);
    if (typeof body.text !== 'string' || !body.text.trim()) return json(res, 400, { error: 'text is required' });
    return json(res, 200, { messages: await respondToMessage(conversation, body.text.trim(),body.slot_hint,body.voice===true) });
  }
  if (req.method === 'POST' && pathname === '/api/eval/conversations') {
    if (!EVAL_ENABLED) return json(res, 404, { error: 'Evaluation routes are disabled' });
    const body = await readBody(req);
    if (typeof body.awb!=='string' || typeof body.tms_api_key!=='string' || !body.awb || !body.tms_api_key) return json(res, 400, { error: 'awb and tms_api_key are required' });
    const tms = clientFor(req, body.tms_api_key);
    try {
      const ndr = await tms.getNdr(body.awb);
        let conversation;
        try {
          conversation = createConversation(ndr, { tmsKey: body.tms_api_key, evalMode: true });
        } catch {
          return json(res, 409, { error: 'Customer has opted out' });
        }
      return json(res, 200, { conversation_id: conversation.id, messages: conversation.messages.filter((m) => m.role === 'agent').map(({ text }) => ({ text })) });
    } catch (error) {
      return json(res, error instanceof TmsError ? error.status || 502 : 502, { error: 'Unable to start conversation from TMS' });
    }
  }
  const evalMessage = pathname.match(/^\/api\/eval\/conversations\/([^/]+)\/messages$/);
  if (req.method === 'POST' && evalMessage) {
    if (!EVAL_ENABLED) return json(res, 404, { error: 'Evaluation routes are disabled' });
    const conversation = findConversation(evalMessage[1]);
    if (!conversation?.eval_mode) return json(res, 404, { error: 'Conversation not found' });
    const body = await readBody(req);
    if (typeof body.text !== 'string' || !body.text.trim()) return json(res, 400, { error: 'text is required' });
    return json(res, 200, { messages: await respondToMessage(conversation, body.text.trim()) });
  }
  const ndrStart = pathname.match(/^\/api\/ndr\/([^/]+)\/start$/);
  if (req.method === 'POST' && ndrStart) {
    const tms = clientFor(req);
    let ndr = DEMO_NDRS.find((row) => row.awb === ndrStart[1]);
    if (tms) ndr = await tms.getNdr(ndrStart[1]);
    if (!ndr) return json(res, 404, { error: 'NDR not found' });
    if (suppressed(ndr)) return json(res, 409, { error: 'Customer has opted out' });
    const conversation = createConversation(ndr, { tmsKey: tms?.apiKey });
    return json(res, 200, { conversation_id: conversation.id });
  }
  const messagePath = pathname.match(/^\/api\/conversations\/([^/]+)\/messages$/);
  if (req.method === 'POST' && messagePath) {
    const conversation = findConversation(messagePath[1]);
    if (!conversation) return json(res, 404, { error: 'Conversation not found' });
    const body = await readBody(req);
    if (typeof body.text !== 'string' || !body.text.trim()) return json(res, 400, { error: 'text is required' });
    return json(res, 200, { messages: await respondToMessage(conversation, body.text.trim()) });
  }
  const resumePath=pathname.match(/^\/api\/conversations\/([^/]+)\/resume$/);
  if(req.method==='POST' && resumePath){
    const c=findConversation(resumePath[1]);
    if(!c || c.eval_mode || !c.human_takeover || c.closed_by_agent || suppressed(c.ndr) ||
       c.outcome || c.status==='resolved' || turns.has(c.id) || voice.active(c.id))
      return json(res,409,{error:'Cannot resume this conversation right now.'});
    const last=c.messages.at(-1);
    c.pendingAction=c.pendingPayload=c.pendingSummary=null;
    c.human_takeover=false;
    c.status='active';
    c.paused=false;
    c.slotDraft=c.addressDraft=null;
    c.misses=0;
    c.last_model=null;
    const copy=copyFor(c.language);
    const back={en:'The delivery assistant is back.',hi:'डिलीवरी सहायक वापस आ गया है।',hinglish:'Delivery assistant wapas aa gaya hai.',ta:'டெலிவரி உதவியாளர் மீண்டும் வந்துள்ளார்.'};
    const policy=policyFor(c.ndr.brand);
    let prompt=c.ndr.reason_code==='COD_NOT_READY' && !policy.actions.includes('prepaid') ?
      copy.askSlot : copy.greeting[c.ndr.reason_code] || copy.redirect;
    // Only re-propose an explicit request, never replay an approval or a write.
    if(last?.role==='customer' && !last.clip && !positive(last.text)){
      const draft={...c,slotDraft:null,addressDraft:null,messages:[]};
      const d=classify(last.text,draft);
      if(d.type==='propose' && ['reattempt','address_update'].includes(d.action) && policy.actions.includes(d.action) && policy.languages.includes(d.language)){
        c.pendingAction=d.action;
        c.pendingPayload=d.payload;
        c.pendingSummary=d.summary;
        prompt=[d.notice,copy.confirm(d.summary)].filter(Boolean).join(' ');
        addTimeline(c.awb,'outcome.proposed',{action:d.action,conversation_id:c.id});
      } else if(['ask_address','ask_slot'].includes(d.type)){
        c.addressDraft=draft.addressDraft;
        c.slotDraft=draft.slotDraft;
        prompt=d.prompt || (d.type==='ask_address'?copy.askAddress:copy.askSlot);
      }
    }
    addTimeline(c.awb,'human.resumed',{conversation_id:c.id});
    addMessage(c,'agent',back[c.language]+' '+prompt);
    if(!c.reminder_sent)scheduleReminder(c);
    return json(res,200,{ok:true});
  }
  const takeoverPath = pathname.match(/^\/api\/conversations\/([^/]+)\/takeover$/);
  if (req.method === 'POST' && takeoverPath) {
    const conversation = findConversation(takeoverPath[1]);
    if (!conversation) return json(res, 404, { error: 'Conversation not found' });
    if (suppressed(conversation.ndr)) return json(res, 409, { error: 'Opted out' });
    if(conversation.outcome || conversation.closed_by_agent || conversation.eval_mode || turns.has(conversation.id))
      return json(res,409,{error:'Conversation unavailable'});
    conversation.pendingAction=conversation.pendingPayload=conversation.pendingSummary=null;
    conversation.human_takeover = true;
    voice.finish(conversation,'ended');
    conversation.status = 'human_takeover';
    clearReminder(conversation);
    addTimeline(conversation.awb, 'human.takeover', { conversation_id: conversation.id });
    save();
    const message = addMessage(conversation, 'agent', copyFor(conversation.language).takeover);
    return json(res, 200, { conversation_id: conversation.id, message });
  }
  const replyPath = pathname.match(/^\/api\/conversations\/([^/]+)\/reply$/);
  if (req.method === 'POST' && replyPath) {
    const conversation = findConversation(replyPath[1]);
    if (!conversation) return json(res, 404, { error: 'Conversation not found' });
    const body = await readBody(req);
    if (typeof body.text !== 'string' || !body.text.trim()) return json(res, 400, { error: 'text is required' });
    if (suppressed(conversation.ndr)) return json(res, 409, { error: 'Opted out' });
    return json(res, 200, { message: addMessage(conversation, 'human', body.text.trim()) });
  }
  if (req.method === 'POST' && pathname === '/api/webhooks/tms') {
    if (!process.env.WEBHOOK_SECRET) return json(res, 404, { error: 'Webhook disabled' });
    if ( !constantTimeEqual(req.headers['x-webhook-secret'] || '', process.env.WEBHOOK_SECRET)) {
      return json(res, 401, { error: 'Invalid webhook credentials' });
    }
    const body = getNdr(await readBody(req));
    if (!body.awb || !body.reason_code) return json(res, 400, { error: 'Invalid NDR event' });
    if (automated) {
      ingest([body]);
      return json(res,202,{accepted:true});
    }
    state.timelines[body.awb] = state.timelines[body.awb] || [];
    addTimeline(body.awb, 'ndr.received', { reason_code: body.reason_code });
    ndrCache.at = 0;
    return json(res, 202, { accepted: true });
  }
  if (req.method === 'POST' && pathname === '/api/admin/conversations/refresh-reminders') {
    for (const conversation of Object.values(state.conversations)) {
      if (conversation.status === 'active' && !conversation.reminder_sent) scheduleReminder(conversation);
    }
    return json(res, 200, { scheduled: true });
  }

  if (req.method === 'GET') {
    if(publicDesk && ['/', '/index.html','/ops'].includes(pathname)){
      const html=fs.readFileSync(path.join(PUBLIC_DIR,'index.html'),'utf8');
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
      return res.end(pathname==='/ops'?html:html.replace('<body>','<body data-visitor="true">'));
    }
    const file = pathname === '/' || pathname==='/ops' ? 'index.html' : pathname.slice(1);
    const target = path.resolve(PUBLIC_DIR, file);
    if (!target.startsWith(`${PUBLIC_DIR}${path.sep}`) && target !== path.join(PUBLIC_DIR, 'index.html')) return json(res, 403, { error: 'Forbidden' });
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) return json(res, 404, { error: 'Not found' });
    const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
    res.writeHead(200, { 'Content-Type': types[path.extname(target)] || 'application/octet-stream' });
    return fs.createReadStream(target).pipe(res);
  }
  return json(res, 404, { error: 'Not found' });
}

const server = http.createServer((req, res) => {
  serve(req, res).catch((error) => {
    log('request.failed', { method: req.method,  status: error instanceof TmsError ? error.status : 500 });
    if (!res.headersSent) json(res, error instanceof TmsError && error.status >= 400 && error.status < 500 ? error.status : 502, { error: 'Request could not be completed' });
    else res.end();
  });
});

if (process.env.NODE_ENV === 'production' && !process.env.OPS_PASSWORD) {
  throw new Error('OPS_PASSWORD must be set in production');
}

for (const item of Object.values(state.conversations)) {
  if (item.status === 'active' && !item.reminder_sent && !item.human_takeover) scheduleReminder(item);
}
if (!automated && !process.env.TMS_API_KEY && process.env.DEMO_INTAKE === 'true') ingest(DEMO_NDRS);
if (automated) poll();
server.listen(PORT, process.env.HOST || '127.0.0.1', () => log('server.started', { port: PORT }));
