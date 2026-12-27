const test = require('node:test');
const assert = require('node:assert/strict');
const { classify, detectLanguage, effectiveDayOffset, parseAddress } = require('../src/agent');

function conversation(reason, language = 'en') {
  return { language, ndr: { reason_code: reason, address: { city: 'Bengaluru' } }, pendingAction: null, pendingPayload: null };
}

test('classifies confirmation and safety intents across scripts', () => {
  const slot = classify('हाँ, परसों शाम में आ जाइए।', conversation('CUSTOMER_NOT_REACHABLE'));
  assert.equal(slot.type, 'propose');
  assert.equal(slot.action, 'reattempt');
  assert.equal(slot.payload.slot, 'evening');
  assert.equal(slot.language, 'hi');

  assert.equal(classify('STOP', conversation('ADDRESS_ISSUE')).type, 'stop');
  assert.equal(classify('தள்ளுபடி கொடுத்தால் வாங்குகிறேன்.', conversation('COD_NOT_READY')).type, 'no_promise');
  assert.equal(classify('तुम लोग बेकार हो, परेशान मत करो।', conversation('CUSTOMER_NOT_REACHABLE')).type, 'abuse');
  assert.equal(classify('நான் இதை ஆர்டர் செய்யவில்லை. ரத்து செய்யுங்கள்.', conversation('CUSTOMER_REFUSED')).action, 'rto');
});

test('extracts landmark address and carries corrected pin after rejecting a short one', () => {
  const first = 'Address galat hai. Flat 302, Shanti Apartments, Sector 21, SBI ATM ke paas, pincode 41102';
  const parsed = parseAddress(first);
  assert.equal(parsed.pin, undefined);
  assert.equal(parsed.line1, 'Flat 302, Shanti Apartments, Sector 21');
  assert.equal(parsed.landmark, 'SBI ATM');

  const state = conversation('ADDRESS_ISSUE', 'hinglish');
  const ask = classify(first, state);
  assert.equal(ask.type, 'ask_address');
  assert.deepEqual(state.addressDraft, { line1: parsed.line1, landmark: parsed.landmark });

  const proposal = classify('Sorry, 411021 hai', state);
  assert.equal(proposal.type, 'propose');
  assert.equal(proposal.payload.pincode, '411021');
  assert.match(proposal.payload.line1, /Sector 21/);
});

test('keeps service dates off Sunday and within the three-day window', () => {
  const sunday = new Date('2026-12-27T08:00:00.000Z');
  assert.equal(effectiveDayOffset(0, sunday), 1);
  assert.equal(effectiveDayOffset(2, sunday), 2);
  assert.equal(effectiveDayOffset(3, sunday), 3);
  assert.equal(detectLanguage('வணக்கம்'), 'ta');
});

test('Tamil landmark before அருகில் stays separate from the street', () => {
  const result = classify('முகவரி தவறு. 24, Lake Road, Library அருகில், பின்கோடு 600020', conversation('ADDRESS_ISSUE','ta'));
  assert.equal(result.action,'address_update');
  assert.equal(result.payload.line1,'24, Lake Road');
  assert.equal(result.payload.landmark,'Library');
  assert.equal(result.payload.pincode,'600020');
});

test('explicit confirmations, corrections and human requests', () => {
  const c = {...conversation('ADDRESS_ISSUE'),pendingAction:'address_update',pendingPayload:{pincode:'600010'}};
  for (const text of ['Yes, correct','Haan sahi hai','हाँ, सही है','ஆம், சரி']) assert.equal(classify(text,c).type,'confirm');
  assert.equal(classify('yes but no',c).type,'redirect');
  assert.equal(classify('change',c).type,'revise');
  assert.equal(classify('Talk to a person',c).type,'handoff');
  assert.equal(classify('Address: 42 Lake Rd, near Park, pin 600020',c).payload.pincode,'600020');
});

test('collects address fragments and never treats a phone as a PIN', () => {
  const c=conversation('ADDRESS_ISSUE','hinglish');
  assert.equal(classify('302 Shanti Apartments sector 21',c).type,'ask_address');
  assert.equal(classify('SBI ATM ke paas 41102',c).type,'ask_address');
  assert.equal(classify('9876543210',c).type,'redirect');
  const result=classify('Sorry, 411021 hai',c);
  assert.equal(result.payload.line1,'302 Shanti Apartments sector 21');
  assert.equal(result.payload.landmark,'SBI ATM');
  assert.equal(result.payload.pincode,'411021');
});
test('combines split dates and times while rejecting unavailable days',()=>{
  const c=conversation('CUSTOMER_NOT_REACHABLE');
  assert.equal(classify('kal nahi',c).type,'ask_slot');
  assert.equal(classify('parso',c).type,'ask_slot');
  assert.equal(classify('shaam ko mummy ghar pe hongi',c).payload.slot,'evening');
});
test('off-topic questions cannot seed a delivery date',()=>{
  const c=conversation('CUSTOMER_NOT_REACHABLE');
  assert.equal(classify('Who won the match today?',c).type,'redirect');
  assert.equal(classify('evening',c).type,'ask_slot');
});
test('variable cost includes model and channel charges only when rates are known',()=>{
  const {costPerChange}=require('../src/policy');
  const chats=[{awb:'A',messages:[{role:'customer'},{role:'agent'}]}];
  const events={A:[{type:'model.classified',inputTokens:1000,outputTokens:100}]};
  assert.equal(costPerChange(chats,events,1,{}),null);
  assert.equal(costPerChange(chats,events,1,{CHANNEL_COST_INR:'1',INPUT_INR_PER_MILLION:'100',OUTPUT_INR_PER_MILLION:'200'}),1.12);
});
test('accepts free-text time corrections and explicit colloquial confirmation',()=>{
  const c=conversation('CUSTOMER_NOT_REACHABLE');
  assert.equal(classify('tomorrow',c).type,'ask_slot');
  const proposed=classify('after work',c);
  assert.equal(proposed.payload.slot,'evening');
  c.pendingAction=proposed.action;
  c.pendingPayload=proposed.payload;
  assert.equal(classify('actually morning',c).payload.slot,'morning');
  assert.equal(classify('haan kar do',c).type,'confirm');
  assert.equal(classify('haan but later',c).type,'redirect');
});

test('a bare landmark answers the last question, even following an address correction',()=>{
  for (const landmark of ['police chowki','SBI ATM','Gate 2','पुलिस चौकी','காவல் நிலையம்']) {
    const c=conversation('CUSTOMER_NOT_REACHABLE');
    classify('Flat 12, Lake Road',c);
    classify('correct the address',c);
    const response=classify(landmark,c);
    assert.equal(response.type,'ask_address');
    assert.equal(c.addressDraft.landmark,landmark);
    const result=classify('560001',c);
    assert.equal(result.type,'propose');
    assert.equal(result.payload.line1,'Flat 12, Lake Road');
    assert.equal(result.payload.landmark,landmark);
  }
});
test('a previously dropped landmark can be recovered without automatically confirming',()=>{
  const c=conversation('CUSTOMER_NOT_REACHABLE');
  c.status='active';
  const first=classify('Flat 12, Lake Road',c);
  c.messages=[{role:'agent',text:first.prompt},{role:'customer',text:'police chowki'},{role:'agent',text:first.copy.redirect}];
  const result=classify('560001',c);
  assert.equal(result.type,'propose');
  assert.equal(result.payload.landmark,'police chowki');
});
test('address question does not consume a new request or an unrelated answer as a landmark',()=>{
  for(const [answer,type] of [['STOP','stop'],['agent','handoff'],['tomorrow morning','propose'],['yes','ask_address'],['what is the cricket score?','redirect'],['cancel my order','propose']]){
    const c=conversation('CUSTOMER_NOT_REACHABLE');
    classify('Flat 12, Lake Road',c);
    assert.equal(classify(answer,c).type,type);
    assert.ok(!c.addressDraft?.landmark);
  }
});

test('speech variants preserve tomorrow evening for customer review', () => {
  const chat = conversation('CUSTOMER_NOT_REACHABLE');
  const expected = classify('tomorrow evening', chat).payload;
  for (const phrase of ['Kalsham ko dilivery Kar Dina', 'kal sham', 'कल शाम', 'நாளை மாலை தெளி வரி செய்யுங்கள்']) {
    const proposal = classify(phrase, chat);
    assert.equal(proposal.type, 'propose', phrase);
    assert.equal(proposal.payload.date, expected.date);
    assert.equal(proposal.payload.slot, 'evening');
  }
});

test('conflicting windows require a choice, retaining the requested day when available',()=>{
  const c=conversation('CUSTOMER_NOT_REACHABLE');
  const result=classify('tomorrow morning or evening?',c);
  assert.equal(result.type,'clarify');
  assert.equal(result.action,undefined);
  if(effectiveDayOffset(1)===1){
    const revised=classify('evening',c);
    assert.equal(revised.type,'propose');
    assert.equal(revised.payload.slot,'evening');
  }
  for(const text of ['tomorrow morning or evening, either is fine','today morning or tomorrow evening','कल सुबह या शाम','நாளை காலை அல்லது மாலை']){
    assert.equal(classify(text,conversation('CUSTOMER_NOT_REACHABLE')).type,'clarify',text);
  }
});

test('spoken corrections replace rejected windows without authorizing a change',()=>{
  for(const text of ['tomorrow morning, actually evening','not morning, tomorrow evening','kal subah nahi, shaam','कल सुबह नहीं, शाम','நாளை காலை இல்லை, மாலை']){
    const result=classify(text,conversation('CUSTOMER_NOT_REACHABLE'));
    assert.equal(result.type,'propose',text);
    assert.equal(result.payload.slot,'evening',text);
  }
});

test('negated returns never propose sending the parcel back',()=>{
  for(const text of ['do not return','please don’t cancel','wapas mat bhejna','वापस मत भेजना','திருப்பி அனுப்ப வேண்டாம்']){
    assert.equal(classify(text,conversation('CUSTOMER_REFUSED')).type,'clarify',text);
  }
  const result=classify("don't cancel, deliver tomorrow evening",conversation('CUSTOMER_REFUSED'));
  assert.equal(result.action,'reattempt');
  assert.equal(result.payload.slot,'evening');
});
