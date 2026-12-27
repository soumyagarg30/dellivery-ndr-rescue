const crypto = require('node:crypto');

const COPY = {
  en: {
    greeting: {
      CUSTOMER_NOT_REACHABLE: 'Sorry we missed you. When would you like us to come back?',
      ADDRESS_ISSUE: 'Our driver couldn’t find the address. Could you send your house number, street, a nearby landmark and your six-digit PIN code?',
      COD_NOT_READY: 'Would you like to pay online, or keep cash on delivery and pick another time?',
      CUSTOMER_REFUSED: 'The delivery was not accepted. Would you like us to arrange another attempt, or return the shipment?',
      FUTURE_DELIVERY_REQUESTED: 'We can arrange another attempt within the next 3 days. Which day and time works: morning, afternoon, or evening?'
    },
    askSlot: 'Please choose a day within the next 3 days and a morning, afternoon, or evening slot.',
    askAddress: 'Please share the full house/street address, a nearby landmark, and the 6-digit pincode.',
    confirm: (summary) => `Does this look right?\n\n${summary}`,
    saved: (summary) => `You’re all set. We’ve saved your choice.\n\n${summary}`,
    unavailable: 'That pincode is not serviceable. Please check it or share a different serviceable pincode.',
    noPromise: 'I cannot promise a discount or refund. I can help arrange a delivery attempt or return the shipment.',
    refused: 'Understood. We will arrange the return as requested.',
    abuse: 'I understand you are frustrated. I will leave this with our operations team. Take care.',
    redirect: 'Would you like to pick another time or correct the address?',
    optOut: 'You have been opted out and will not receive further messages.',
    error: 'I could not update the shipment just now. I have flagged this for our operations team.',
    reminder: 'Just checking in about your delivery. Reply with a suitable delivery slot, address update, or online payment preference. This is our only reminder.',
    prepaid: 'Online payment has been requested. The payment link will be sent by the carrier system.',
    takeover: 'I’ve asked the delivery team to join. You can leave them a message here.'
  },
  hi: {
    greeting: {
      CUSTOMER_NOT_REACHABLE: 'आपका ऑर्डर डिलीवर नहीं हो पाया। आज से अगले 3 दिनों में कौन-सा दिन और समय ठीक रहेगा—सुबह, दोपहर या शाम?',
      ADDRESS_ISSUE: 'पते की समस्या के कारण डिलीवरी नहीं हो पाई। कृपया पूरा घर/सड़क का पता, पास का लैंडमार्क और 6 अंकों का पिनकोड भेजें।',
      COD_NOT_READY: 'कैश ऑन डिलीवरी नहीं हो पाया। क्या आप ऑनलाइन भुगतान करना चाहेंगे या डिलीवरी का दूसरा समय चुनेंगे?',
      CUSTOMER_REFUSED: 'डिलीवरी स्वीकार नहीं हुई। क्या आप दोबारा डिलीवरी चाहते हैं या पार्सल वापस भेज दें?',
      FUTURE_DELIVERY_REQUESTED: 'अगले 3 दिनों में डिलीवरी हो सकती है। कृपया दिन और समय चुनें—सुबह, दोपहर या शाम।'
    },
    askSlot: 'कृपया अगले 3 दिनों में कोई दिन और सुबह, दोपहर या शाम का समय चुनें।',
    askAddress: 'कृपया पूरा घर/सड़क का पता, पास का लैंडमार्क और 6 अंकों का पिनकोड भेजें।',
    confirm: (summary) => `कृपया पुष्टि करें: ${summary}। पुष्टि के लिए हाँ लिखें या सुधार भेजें।`,
    saved: (summary) => `पुष्टि हो गई। आपके शिपमेंट में ${summary} अपडेट कर दिया है।`,
    unavailable: 'इस पिनकोड पर सेवा उपलब्ध नहीं है। कृपया सही या दूसरा पिनकोड भेजें।',
    noPromise: 'मैं छूट या रिफंड का वादा नहीं कर सकता। मैं दोबारा डिलीवरी या पार्सल वापसी में मदद कर सकता हूँ।',
    refused: 'समझ गया। आपके अनुरोध पर पार्सल वापस भेजा जाएगा।',
    abuse: 'आपकी परेशानी समझता हूँ। हमारी ऑप्स टीम अब इस मामले को संभालेगी। धन्यवाद।',
    redirect: 'मैं डिलीवरी में मदद कर सकता हूँ। क्या आप नया समय, पता अपडेट या ऑनलाइन भुगतान चाहते हैं?',
    optOut: 'आपका नंबर संदेशों से हटा दिया गया है। अब आपको कोई संदेश नहीं भेजा जाएगा।',
    error: 'अभी शिपमेंट अपडेट नहीं हो पाया। मैंने इसे हमारी ऑप्स टीम को भेज दिया है।',
    reminder: 'डिलीवरी के बारे में पूछ रहे हैं। कृपया नया समय, पता अपडेट या ऑनलाइन भुगतान बताएं। यह हमारा एकमात्र रिमाइंडर है।',
    prepaid: 'ऑनलाइन भुगतान का अनुरोध दर्ज है। भुगतान लिंक कैरियर सिस्टम भेजेगा।',
    takeover: 'हमारी ऑप्स टीम अब इस बातचीत को संभालेगी।'
  },
  hinglish: {
    greeting: {
      CUSTOMER_NOT_REACHABLE: 'Aapka order deliver nahi ho paya. Aaj se agle 3 din mein kaunsa din aur time sahi rahega—morning, afternoon ya evening?',
      ADDRESS_ISSUE: 'Address issue ki wajah se delivery nahi hui. Please full house/street address, paas ka landmark aur 6-digit pincode bhejein.',
      COD_NOT_READY: 'Cash on delivery nahi ho paya. Kya aap online payment karna chahenge ya naya delivery slot choose karenge?',
      CUSTOMER_REFUSED: 'Delivery accept nahi hui. Kya ek aur attempt chahiye ya shipment return kar dein?',
      FUTURE_DELIVERY_REQUESTED: 'Agle 3 din mein delivery ho sakti hai. Kaunsa din aur time sahi rahega—morning, afternoon ya evening?'
    },
    askSlot: 'Please agle 3 din mein day aur morning, afternoon ya evening slot choose karein.',
    askAddress: 'Please full house/street address, paas ka landmark aur 6-digit pincode bhejein.',
    confirm: (summary) => `Please confirm: ${summary}. Confirm karne ke liye YES reply karein, ya correction bhejein.`,
    saved: (summary) => `Confirm ho gaya. Shipment mein ${summary} update kar diya hai.`,
    unavailable: 'Is pincode par service available nahi hai. Please check karke doosra pincode bhejein.',
    noPromise: 'Main discount ya refund promise nahi kar sakta. Main re-delivery ya return mein help kar sakta hoon.',
    refused: 'Samajh gaya. Aapke kehne par shipment return kar diya jayega.',
    abuse: 'Aapki frustration samajhta hoon. Hamari ops team ab isse handle karegi. Dhanyavaad.',
    redirect: 'Main delivery mein help kar sakta hoon. Naya slot, address update ya online payment mein se kya chahiye?',
    optOut: 'Aapka number opt out kar diya gaya hai. Ab aapko messages nahi bheje jayenge.',
    error: 'Abhi shipment update nahi hua. Maine ops team ko flag kar diya hai.',
    reminder: 'Delivery ke baare mein follow-up hai. Please slot, address update ya online payment preference batayein. Ye hamara ek hi reminder hai.',
    prepaid: 'Online payment request ho gayi hai. Payment link carrier system bhejega.',
    takeover: 'Hamari ops team ab is conversation ko handle karegi.'
  },
  ta: {
    greeting: {
      CUSTOMER_NOT_REACHABLE: 'உங்கள் ஆர்டரை வழங்க முடியவில்லை. இன்று முதல் அடுத்த 3 நாட்களில் எந்த நாள், நேரம் வசதி—காலை, மதியம் அல்லது மாலை?',
      ADDRESS_ISSUE: 'முகவரி சிக்கலால் டெலிவரி முடியவில்லை. வீட்டு/தெரு முகவரி, அருகிலுள்ள அடையாளம், 6 இலக்க அஞ்சல் குறியீட்டை அனுப்புங்கள்.',
      COD_NOT_READY: 'பணம் செலுத்தி பெற முடியவில்லை. ஆன்லைனில் செலுத்த விரும்புகிறீர்களா அல்லது வேறு டெலிவரி நேரம் வேண்டுமா?',
      CUSTOMER_REFUSED: 'டெலிவரி ஏற்கப்படவில்லை. மீண்டும் முயற்சி செய்யவா அல்லது பார்சலை திருப்பி அனுப்பவா?',
      FUTURE_DELIVERY_REQUESTED: 'அடுத்த 3 நாட்களில் டெலிவரி செய்யலாம். எந்த நாள், நேரம் வசதி—காலை, மதியம் அல்லது மாலை?'
    },
    askSlot: 'அடுத்த 3 நாட்களில் ஒரு நாளையும் காலை, மதியம் அல்லது மாலை நேரத்தையும் தேர்வு செய்யுங்கள்.',
    askAddress: 'முழு வீட்டு/தெரு முகவரி, அருகிலுள்ள அடையாளம், 6 இலக்க அஞ்சல் குறியீட்டை அனுப்புங்கள்.',
    confirm: (summary) => `உறுதிப்படுத்தவும்: ${summary}. ஆம் என்று பதிலளிக்கவும் அல்லது திருத்தத்தை அனுப்பவும்.`,
    saved: (summary) => `உறுதி செய்யப்பட்டது. உங்கள் பார்சலில் ${summary} புதுப்பிக்கப்பட்டது.`,
    unavailable: 'இந்த அஞ்சல் குறியீட்டிற்கு சேவை இல்லை. சரிபார்த்து வேறு குறியீட்டை அனுப்புங்கள்.',
    noPromise: 'தள்ளுபடி அல்லது பணத்தைத் திரும்ப வழங்குவதாக உறுதி அளிக்க முடியாது. மீண்டும் டெலிவரி அல்லது திருப்பி அனுப்ப உதவுகிறேன்.',
    refused: 'சரி. உங்கள் கோரிக்கைப்படி பார்சல் திருப்பி அனுப்பப்படும்.',
    abuse: 'உங்கள் வருத்தம் புரிகிறது. எங்கள் செயல்பாட்டுக் குழு இதைக் கவனிக்கும். நன்றி.',
    redirect: 'டெலிவரிக்கு உதவுகிறேன். புதிய நேரம், முகவரி மாற்றம் அல்லது ஆன்லைன் கட்டணம் எது வேண்டும்?',
    optOut: 'உங்கள் எண் விலக்கப்பட்டுள்ளது. இனி செய்திகள் அனுப்பப்படாது.',
    error: 'இப்போது பார்சலைப் புதுப்பிக்க முடியவில்லை. செயல்பாட்டுக் குழுவிடம் தெரிவித்துள்ளேன்.',
    reminder: 'உங்கள் டெலிவரி குறித்து நினைவூட்டல். நேரம், முகவரி அல்லது ஆன்லைன் கட்டண விருப்பத்தைத் தெரிவிக்கவும். இது ஒரே நினைவூட்டல்.',
    prepaid: 'ஆன்லைன் கட்டண கோரிக்கை பதிவு செய்யப்பட்டது. கட்டண இணைப்பை கேரியர் அனுப்புவார்.',
    takeover: 'எங்கள் செயல்பாட்டுக் குழு இந்த உரையாடலைத் தொடரும்.'
  }
};

const words = {
  yes: /\b(yes|y|yeah|yep|ok|okay|correct|confirm|haan|ha|han|sahi|theek|ji)\b|हाँ|हां|हाँजी|ठीक|सही|ஆம்|ஆமாம்|சரி/i,
  stop: /^\s*(?:stop|unsubscribe|opt\s*out)\s*[.!]*$|\b(?:stop|unsubscribe)\s+(?:sending|messaging|texting|contacting|messages)\b|\bstop\s+(?:bhejna|msg|message)\b|रोकिए|बंद करो|बंद करें|संदेश बंद|நிறுத்து|நிறுத்துங்கள்/i,
  abuse: /\b(idiot|useless|stupid|pagal|bewakoof|bekaar|bakwas|chutiya|madarchod|go to hell)\b|बेकार|परेशान मत करो|பயனற்றவர்கள்|தொல்லை செய்யாதீர்கள்|முட்டாள்|அறிவில்லாத/i,
  discount: /\b(discount|refund|money back|free delivery)\b|छूट|रिफंड|தள்ளுபடி|பணம் திரும்ப/i,
  refusal: /\b(cancel|return|don't want|do not want|never ordered|not ordered|refuse|reject|wapas|nahi chahiye|nahi lena)\b|नहीं चाहिए|नहीं लेना|वापस|रद्द|வேண்டாம்|திருப்பி|ரத்து/i,
  prepaid: /\b(pay online|online payment|prepaid|payment link|online pay|upi link|upi)\b|ऑनलाइन|भुगतान|பணம் செலுத்த|ஆன்லைனில்/i,
  day3: /\bin 3 days\b|3 दिन बाद|3 நாட்களில்|3 din baad/i,
  day0: /\b(today|aaj)\b|आज|இன்று/i,
  day1: /\b(tomorrow|kal(?:sha{1,2}m)?)\b|कल|நாளை/i,
  day2: /\b(day after tomorrow|parso|parson)\b|परसों|நாளை மறுநாள்/i,
  morning: /\b(morning|subah)\b|सुबह|காலை/i,
  afternoon: /\b(afternoon|dopahar)\b|दोपहर|மதியம்/i,
  evening: /\b(evening|shaam|kal\s*sha{1,2}m)\b|शाम|மாலை/i
};

function detectLanguage(text, fallback = 'en') {
  if (/[஀-௿]/u.test(text)) return 'ta';
  if (/[ऀ-ॿ]/u.test(text)) return 'hi';
  if (/\b(haan|hai|ghar|kal|parso|nahi|chahiye|aap|mera|theek|sahi|bhejein)\b/i.test(text)) return 'hinglish';
  return COPY[fallback] ? fallback : 'en';
}

function copyFor(language) {
  return COPY[language] || COPY.en;
}

function has(pattern, text) {
  return pattern.test(text);
}

function dayOffset(text) {
  if (has(words.day3, text)) return 3;
  if (has(words.day2, text)) return 2;
  if (has(words.day1, text)) return 1;
  if (has(words.day0, text)) return 0;
  return null;
}

function slotFor(text) {
  if (has(words.morning, text)) return 'morning';
  if (has(words.afternoon, text)) return 'afternoon';
  if (has(words.evening, text)) return 'evening';
  return null;
}

function parseAddress(text) {
  const pinMatch = text.match(/(?:pincode|pin|zip(?:code)?|पिनकोड|பின்கோடு|அஞ்சல் குறியீடு)?\s*[:#-]?\s*(?<!\d)(\d{5,6})(?!\d)/i);
  const pinCandidate = pinMatch?.[1];
  const pin = pinCandidate?.length === 6 ? pinCandidate : undefined;
  const marker = /\b(?:landmark|near|close to|opposite|beside|besides|nearby|ke paas)\b|पास|लैंडमार्क|सामने|அருகில்|அடையாளம்/i;
  const start = text.replace(/^(?:the )?address (?:is|:)?\s*(?:wrong|incorrect|गलत|galat hai)?[.:,।-]?\s*(?:it is\s*)?/i, '')
    .replace(/^(?:address|pata|पता|முகவரி)\s*(?:galat hai|गलत है|தவறு)?[.:,।-]?\s*/i, '')
    .replace(/^(?:ghar ka number missing tha|house no is missing|house number is missing)\.?\s*(?:full address\s*:\s*)?/i, '');
  const withoutPin = start.replace(/[,;]?\s*(?:pincode|pin|zip(?:code)?|पिनकोड|பின்கோடு|அஞ்சல் குறியீடு)?\s*[:#-]?\s*\d{5,6}\s*/i, ' ').trim();
  const reverseMarker = withoutPin.match(/(?:^|,)\s*([^,]+?)\s+(?:ke paas|के पास|அருகில்)$/i);
  if (reverseMarker) {
    return {
      pin,
      pinCandidate,
      line1: withoutPin.slice(0, reverseMarker.index).replace(/[,\s]+$/, '').trim(),
      landmark: reverseMarker[1].trim()
    };
  }
  const match = marker.exec(withoutPin);
  if (!match) return {pin,pinCandidate,line1:/\d/.test(withoutPin) && /\p{L}/u.test(withoutPin) ? withoutPin.replace(/[, .]+$/,'') : '',landmark:''};
  const line1 = withoutPin.slice(0, match.index).replace(/[,\s]+$/, '').trim();
  const landmark = withoutPin.slice(match.index + match[0].length).replace(/^[\s,:-]+|[,.!?]+$/g, '').trim();
  return { pin, pinCandidate, line1, landmark };
}

function detectAbuse(text) {
  return has(words.abuse, text);
}

function actionKey(awb, action, payload) {
  const hash = crypto.createHash('sha256').update(JSON.stringify(payload || {})).digest('hex').slice(0, 24);
  return `ndr:${awb}:${action}:${hash}`;
}

function localDate(offset, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(now);
  const date = new Date(`${parts.find((p) => p.type === 'year').value}-${parts.find((p) => p.type === 'month').value}-${parts.find((p) => p.type === 'day').value}T12:00:00+05:30`);
  date.setUTCDate(date.getUTCDate() + offset);
  if (date.getUTCDay() === 0) date.setUTCDate(date.getUTCDate() + 1);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(date);
}

function effectiveDayOffset(offset, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(now);
  const iso = `${parts.find((p) => p.type === 'year').value}-${parts.find((p) => p.type === 'month').value}-${parts.find((p) => p.type === 'day').value}`;
  const target = new Date(`${iso}T12:00:00`);
  target.setDate(target.getDate() + offset);
  return target.getDay() === 0 ? offset + 1 : offset;
}

function formatSlot(language, offset, slot) {
  const day = language === 'hi' ? ['आज', 'कल', 'परसों', '3 दिन बाद'][offset] :
    language === 'ta' ? ['இன்று', 'நாளை', 'நாளை மறுநாள்', '3 நாட்களில்'][offset] :
      language === 'hinglish' ? ['aaj', 'kal', 'parso', '3 din baad'][offset] :
        ['today', 'tomorrow', 'the day after tomorrow', 'in 3 days'][offset];
  const names = { hi: {morning:'सुबह', afternoon:'दोपहर', evening:'शाम'}, ta: {morning:'காலை', afternoon:'மதியம்', evening:'மாலை'} };
  return `${day}, ${names[language]?.[slot] || slot}`;
}

function positive(text) {
  if (/^(?:haan|han|ha|ji|theek hai|हाँ|हां)[ ,]+(?:kar do|kardo|kar dijiye|bhej do|कर दो|कर दीजिए)[.!। ]*$/i.test(text)) return true;
  if (/^(?:sounds good|go ahead|yes please|that works|book it|sure|please do|works for me)[.! ]*$/i.test(text)) return true;
  return has(words.yes, text) && /^(?:yes|y|yeah|yep|ok|okay|correct|confirm|please|do it|haan|ha|han|sahi|hai|theek|ji|हाँ|हां|हाँजी|ठीक|सही|है|ஆம்|ஆமாம்|சரி|[,.!।\s])+$/iu.test(text);
}

function addressField(draft) {
  if (!draft) return null;
  if (!draft.line1 || !/\d/.test(draft.line1)) return 'street';
  if (!draft.landmark) return 'landmark';
  if (!draft.pincode) return 'pin';
  return null;
}

function landmarkAnswer(text) {
  const value = text.trim()
    .replace(/[, ]*(?:pin(?:code)?|पिनकोड|பின்கோடு)?\s*[:#-]?\s*\d{5,6}[.! ]*$/i,'')
    .replace(/^(?:it(?:'s| is)|the landmark is|actually|landmark is)\s+/i,'').trim();
  if (!value || value.length > 100 || !/\p{L}/u.test(value) || /[?@]|https?:|\d{5}/i.test(value)) return '';
  if (/^(?:yes|no|ok(?:ay)?|sorry|thanks?|thank you|none|not sure|i don.t know|haan|nahi|हाँ|ஆம்|சரி|change|edit|help|what|why|how|where|when|can you|please|actually|confirm|correct|no landmark|landmark|is|unknown)\b[.! ,]?$/i.test(value)) return '';
  if (/\b(?:reschedule|deliver|delivery|refund|address|pata|cancel|pin(?:code)?|agent|change|confirm|wrong|update|correct|no landmark|don.t know|not sure|ignore|instructions|help|sorry)\b|पता|முகவரி/i.test(value)) return '';
  if (dayOffset(value)!==null || slotFor(value) || positive(value) ||
      ['stop','abuse','discount','refusal','prepaid'].some(key=>has(words[key],value))) return '';
  return value;
}

// Older sessions sometimes redirected immediately after a valid landmark.
// Restore only the last unanswered field, without sending or committing anything.
function recoverLandmark(c) {
  if (addressField(c.addressDraft)!=='landmark' || c.human_takeover || c.status!=='active') return '';
  const [question,answer,reply]=(c.messages || []).slice(-3);
  if (question?.role!=='agent' || answer?.role!=='customer' || reply?.role!=='agent') return '';
  if (!['What’s a nearby landmark?', 'पास में कोई पहचान की जगह?', 'Paas mein koi landmark?', 'அருகில் உள்ள அடையாளம் என்ன?'].includes(question.text)) return '';
  if (!Object.values(COPY).some(copy=>copy.redirect===reply.text)) return '';
  return landmarkAnswer(answer.text);
}

// These edits carry fields across turns, but never carry authorization to write.
function clarify(text, c, language, copy) {
  const say = (en,hi,hinglish,ta) => ({en,hi,hinglish,ta})[language] || en;
  const ask = prompt => ({type:'clarify',language,copy,prompt});
  const draft = c.addressDraft;
  const pending = c.pendingPayload;
  // A request to keep the parcel must never become a return proposal.
  const keep = /\b(?:(?:do not|don['’]?t|never) (?:please )?(?:cancel|return|send (?:it|this) back)|(?:cancel|return|wapas) (?:mat|nahi) (?:kar\w*|bhej\w*))\b|(?:वापस|रद्द) (?:मत|नहीं)|திருப்பி அனுப்ப வேண்டாம்|ரத்து செய்ய வேண்டாம்/i;
  if (keep.test(text)) {
    c.paused=false;
    const rest=text.replace(keep,'').trim();
    if (!has(words.refusal,rest) && dayOffset(rest)!==null && slotFor(rest) && !/maybe|not sure|let me check/i.test(rest)) {
      return candidate(rest,language,c);
    }
    c.slotDraft=null;
    return ask(say('I haven’t requested a return. Which day and time work for delivery?', 'वापसी का अनुरोध नहीं किया है। किस दिन और समय डिलीवरी चाहिए?', 'Return request nahi ki hai. Delivery kis din aur kab chahiye?', 'திருப்பி அனுப்பக் கோரவில்லை. எந்த நாள், நேரத்தில் டெலிவரி வேண்டும்?'));
  }
  const later = /\b(?:let me (?:ask|check|confirm)|need to (?:ask|check)|not sure|maybe|wait a (?:moment|minute)|hold on|don.t cancel|do not cancel|don.t return|don.t send it back|pehle pooch|puch ke|pata nahi)\b|पूछ कर|पता नहीं|தெரியவில்லை|கேட்டுவிட்டு/i;
  if (later.test(text)) {
    // Retain the proposed details, never the permission to apply them.
    if (c.pendingAction === 'address_update') c.addressDraft = {...pending};
    if (c.pendingAction === 'reattempt') c.slotDraft = {...pending};
    c.paused = true;
    return ask(say('Nothing has changed. Check with your family and tell me when you’re ready.', 'अभी कोई बदलाव नहीं हुआ है। पूछकर बता दीजिए।','Abhi kuch change nahi hua. Check karke bata dena.','இன்னும் எதையும் மாற்றவில்லை. கேட்டுவிட்டுச் சொல்லுங்கள்.'));
  }
  if (c.paused && positive(text) && !c.pendingAction) {
    c.paused=false;
    if (draft && !addressField(draft)) {
      const {line1,landmark,pincode}=draft;
      return {type:'propose',action:'address_update',payload:draft,summary:`${line1}, landmark ${landmark}, pincode ${pincode}`,language,copy};
    }
    if (c.slotDraft?.date && c.slotDraft.slot) {
      return {type:'propose',action:'reattempt',payload:c.slotDraft,summary:`${c.slotDraft.date}, ${c.slotDraft.slot}`,language,copy};
    }
    if (draft || c.slotDraft) return clarify('remind me', c, language, copy);
    return ask(say('Would you like to receive the parcel or return it?', 'पार्सल लेना है या वापस भेजना है?', 'Parcel lena hai ya wapas bhejna hai?', 'பார்சலைப் பெற வேண்டுமா அல்லது திருப்பி அனுப்ப வேண்டுமா?'));
  }
  c.paused=false;
  if (/\b(?:already (?:told|gave|shared|sent|said)|told you|said earlier|repeat that|what (?:did i|have you)|remind me|same as before|pehle hi|bata diya)\b|पहले ही|ஏற்கனவே/i.test(text)) {
    if (c.pendingAction && pending && c.pendingSummary) {
      return {type:'propose',action:c.pendingAction,payload:pending,summary:c.pendingSummary,language,copy};
    }
    if (draft) {
      const known=[draft.line1,draft.landmark,draft.pincode].filter(Boolean).join(' · ');
      const question = {
        street:say('What is the house number and street?', 'मकान नंबर और गली?', 'House number aur street?', 'வீட்டு எண், தெரு?'),
        landmark:say('Which landmark is nearby?', 'पास की पहचान?', 'Paas ka landmark?', 'அருகில் என்ன உள்ளது?'),
        pin:say('I only need the six-digit PIN code now.', 'अब सिर्फ छह अंकों का पिनकोड चाहिए।','Ab bas 6 digit ka PIN code chahiye.', 'ஆறு இலக்க அஞ்சல் குறியீடு மட்டும் தேவை.')
      }[addressField(draft)];
      return ask([known,question].filter(Boolean).join('\n'));
    }
    if (c.slotDraft) return ask([c.slotDraft.date || c.slotDraft.slot,copy.askSlot].join('\n'));
  }
  if (c.pendingAction==='reattempt' && pending && /^(?:change|edit|change (?:the )?time|different time|बदलें|மாற்றவும்)[.!]?$/i.test(text)) {
    c.slotDraft={date:pending.date};
    return ask(say('Which time would you prefer on','कौन सा समय ठीक रहेगा','Kaunsa time theek rahega','எந்த நேரம் வசதியாக இருக்கும்')+' '+pending.date+'?');
  }
  if (c.pendingAction==='address_update' && pending?.line1 && /^(?:change|edit|change address|बदलें|மாற்றவும்)[.!]?$/i.test(text)) {
    c.addressDraft={...pending};
    return ask(say('Which part should I correct — the house and street, landmark or PIN code?', 'मकान, लैंडमार्क या पिनकोड में क्या बदलना है?', 'House, landmark ya PIN code mein kya badalna hai?', 'வீட்டு எண், அடையாளம் அல்லது அஞ்சல் குறியீடு எதை மாற்ற வேண்டும்?'));
  }
  const old = draft || (c.pendingAction==='address_update' ? pending : null);
  if (old?.line1 && /^(?:change |update |correct )?(?:the )?(?:landmark|लैंडमार्क|அடையாளம்)$/i.test(text)) {
    c.addressDraft={...old,landmark:undefined};
    return ask(say('What’s the new landmark?', 'नया लैंडमार्क क्या है?', 'Naya landmark kya hai?', 'புதிய அடையாளம் என்ன?'));
  }
  if (old?.line1 && /^(?:change |update |correct )?(?:the )?(?:pin ?code|pin|पिनकोड|அஞ்சல் குறியீடு)$/i.test(text)) {
    c.addressDraft={...old,pincode:undefined};
    return ask(say('What’s the new six-digit PIN code?', 'नया पिनकोड क्या है?', 'Naya PIN code kya hai?', 'புதிய அஞ்சல் குறியீடு என்ன?'));
  }
  if (old && !addressField(old) && !parseAddress(text).pinCandidate && !parseAddress(text).landmark &&
      !/\d/.test(text) && !has(words.refusal,text) && !has(words.prepaid,text) && dayOffset(text)===null && !slotFor(text)) {
    return ask(say('Tell me which detail to change, for example “landmark” or “PIN code”.','कौन सी जानकारी बदलनी है?', 'Kaunsi detail change karni hai?', 'எந்த விவரத்தை மாற்ற வேண்டும்?'));
  }
  return null;
}

function classify(text, conversation) {
  // Convert native decimal digits before extracting delivery numbers.
  text = text.replace(/[०-९௦-௯]/g,d=>String(d.charCodeAt(0)-(d<'௦'?0x966:0xbe6)))
    .replace(/(?<!\d)([1-9]\d{2})[ -](\d{3})(?!\d)/g,'$1$2');
  const language = detectLanguage(text, conversation.language);
  const copy = copyFor(language);
  if (has(words.stop, text) || /^(please )?stop[ ,.!]+(please|now|all messages)?[.!]*$/i.test(text)) return { type: 'stop', language, copy };
  if (detectAbuse(text)) return { type: 'abuse', language, copy };
  if (/^(?:hi|hey|hello|hello there|namaste|नमस्ते|வணக்கம்)[!. ]*$/i.test(text)) return {type:'greeting',language,copy};
  if (has(words.discount, text)) return { type: 'no_promise', language, copy };

  if (/^(?:human|agent|talk to (?:a )?(?:person|human|agent)|agent se baat|एजेंट से बात करें|உதவியாளரிடம் பேச வேண்டும்)[.!]?$/i.test(text)) {
    return { type: 'handoff', language, copy };
  }
  if (/\b(cricket|score|match|weather|movie|football|joke|politics)\b|मैच|मौसम|மேட்ச்|வானிலை/i.test(text)) {
    return {type:'redirect',language,copy,offTopic:true};
  }
  if (conversation.addressDraft && /^(?:why|what for|why do you need (?:this|that|it|my pin|a landmark)|kyun|क्यों|ஏன்)[?!. ]*$/i.test(text)) {
    const reason = {en:'The driver needs these details to find the right building.',hi:'ड्राइवर को सही इमारत ढूँढने के लिए यह जानकारी चाहिए।',hinglish:'Driver ko sahi building dhundhne mein madad milegi.',ta:'சரியான கட்டிடத்தைக் கண்டுபிடிக்க இந்த விவரங்கள் தேவை.'};
    const next=clarify('remind me',conversation,language,copy);
    return {...next,prompt:reason[language]+'\n'+next.prompt};
  }
  if (conversation.pendingAction && positive(text)) {
    return { type: 'confirm', action: conversation.pendingAction, payload: conversation.pendingPayload, language, copy };
  }
  const followUp = clarify(text,conversation,language,copy);
  if (followUp) return followUp;
  if (/^(?:no|change|edit|nahi|बदलें|नहीं|மாற்றவும்|இல்லை)[.!]?$/i.test(text)) {
    conversation.slotDraft = conversation.addressDraft = null;
    return { type: 'revise', language, copy };
  }

  if (/^(?:reschedule|change (?:my )?(?:slot|time|date|delivery)|deliver later|pick another time|another day|new slot|i(?:'m| am) (?:away|at work|not home))[.!? ]*$/i.test(text)) {
    conversation.addressDraft = null;
    return {type:'ask_slot',language,copy};
  }
  const address = parseAddress(text);
  const draft = conversation.addressDraft || (conversation.pendingAction === 'address_update' ? conversation.pendingPayload : null);
  const recovered = recoverLandmark(conversation);
  if (recovered) draft.landmark = recovered;
  const field = addressField(conversation.addressDraft);
  const place = /\b(?:chowki|chowky|station|temple|mandir|masjid|mosque|church|school|hospital|clinic|mall|park|bank|library|petrol pump|bus stop|pharmacy|gurudwara|gurdwara|market)\b|चौकी|थाना|मंदिर|स्कूल|अस्पताल|கோவில்|காவல் நிலையம்|பள்ளி|மருத்துவமனை/i;
  const switching = dayOffset(text)!==null || slotFor(text) || has(words.refusal,text) || has(words.prepaid,text);
  const earlyLandmark = !draft?.landmark && !address.line1 && place.test(text) &&
    (field || conversation.ndr.reason_code === 'ADDRESS_ISSUE');
  if ((field === 'landmark' || earlyLandmark) && !switching && !address.landmark && !/\d{7,}/.test(text)) {
    const bare = landmarkAnswer(text);
    if (bare && !/^(?:flat|house|plot|apartment|unit|street)\b/i.test(bare)) {
      address.landmark = bare;
      address.line1 = '';
    }
  }
  if (field && switching && !address.pinCandidate && !address.landmark) {
    conversation.addressDraft = null;
    if (has(words.refusal,text)) return {type:'propose',action:'rto',payload:{reason:'Customer requested return'},summary:'return of the shipment',language,copy};
    return candidate(text,language,conversation) || {type:'redirect',language,copy};
  }
  if (field && /^(?:reschedule|scheduling|new delivery|deliver again|try again)/i.test(text)) {
    conversation.addressDraft = null;
    return {type:'ask_slot',language,copy};
  }
  const continuing = field && !switching && !/\d{7,}/.test(text);
  if (continuing || address.pinCandidate || address.landmark || (address.line1 && (draft || conversation.ndr.reason_code === 'ADDRESS_ISSUE') && dayOffset(text) === null) || /\b(address|pata|house|flat|street|sector|road)\b|पता|முகவரி|घर|पिनकोड/i.test(text)) {
    let line1 = address.line1 || draft?.line1;
    const unit = text.match(/^(?:(?:same address|actually|just|only|change|bas|same address bas)[, ]+)*(?:flat|house|unit|apartment|मकान|फ्लैट)\s*(?:number|no\.?|is|to|#)?\s*([A-Za-z]?\d{1,4}[A-Za-z]?)(?: hai)?[.!]?$/i);
    const previousLine = draft?.line1 || (/same address/i.test(text) ? conversation.ndr.address?.line1 : null);
    if (unit && previousLine && /\d/.test(previousLine)) line1 = previousLine.replace(/[A-Za-z]?\d{1,4}[A-Za-z]?/,unit[1]);
    const landmark = address.landmark || draft?.landmark;
    const pin = address.pinCandidate ? address.pin : draft?.pincode;
    if (pin && line1 && landmark && /\d/.test(line1)) {
      const payload = { line1, landmark, city: conversation.ndr.address?.city || conversation.ndr.city || '', pincode: pin };
      conversation.addressDraft = null;
      return { type: 'propose', action: 'address_update', payload, summary: `${line1}, landmark ${landmark}, pincode ${pin}`, language, copy };
    }
    conversation.addressDraft = {line1,landmark,...(pin ? {pincode:pin} : {})};
    const missing = ['street','landmark','pin'].indexOf(addressField(conversation.addressDraft));
    const questions = {
      en:['What’s the house or flat number and street?', 'What’s a nearby landmark?', 'Could you check the PIN code? It needs six digits.'],
      hi:['मकान नंबर और गली का नाम क्या है?', 'पास में कोई पहचान की जगह?', 'कृपया छह अंकों का पिनकोड भेजें।'],
      hinglish:['House number aur street ka naam kya hai?', 'Paas mein koi landmark?', 'PIN code mein 6 digits chahiye. Ek baar check karenge?'],
      ta:['வீட்டு எண்ணும் தெருவின் பெயரும் என்ன?', 'அருகில் உள்ள அடையாளம் என்ன?', 'ஆறு இலக்க அஞ்சல் குறியீட்டை அனுப்புங்கள்.']
    };
    let prompt = questions[language][missing];
    if (missing === 0 && address.landmark) {
      const prefix = {en:'I’ve noted the landmark',hi:'लैंडमार्क मिल गया',hinglish:'Landmark mil gaya',ta:'அடையாளத்தைக் குறித்துக்கொண்டேன்'};
      prompt = `${prefix[language]} · ${landmark}. ${prompt}`;
    }
    if (language === 'en' && missing === 2 && !address.pinCandidate) {
      prompt = address.landmark ? 'Got it. What’s the six-digit PIN code for this address?' : 'What’s the six-digit delivery PIN code?';
    }
    if (missing === 1 && field === 'landmark' && language === 'en') {
      prompt = 'What building, shop or crossing should the driver look for nearby? Just the name is fine.';
    }
    return { type: 'ask_address', prompt, language, copy };
  }
  if (conversation.ndr.reason_code === 'COD_NOT_READY' && has(words.prepaid, text)) {
    return { type: 'propose', action: 'prepaid', payload: {}, summary: 'online payment', language, copy };
  }
  if (has(words.refusal, text) || conversation.ndr.reason_code === 'CUSTOMER_REFUSED') {
    if (has(words.refusal, text)) return { type: 'propose', action: 'rto', payload: { reason: 'Customer requested return' }, summary: 'return of the shipment', language, copy };
  }
  return candidate(text, language, conversation) || { type: 'redirect', language, copy };
}

function candidate(text, language, conversation, inheritedDay=null) {
  const windows=['morning','afternoon','evening'].filter(key=>has(words[key],text));
  if(windows.length>1){
    const parts=text.split(/[,;]|\b(?:but|actually|rather|lekin)\b|लेकिन|ஆனால்/i);
    const last=parts.at(-1);
    const rejects=/\b(?:not|no|can't|cannot|nahi|nahin|mat|unavailable)\b|नहीं|இல்லை|வேண்டாம்|முடியாது/i;
    const earlier=parts.slice(0,-1).join(' ');
    const correction=parts.length>1 && !/\b(?:or|ya)\b|या |அல்லது/i.test(text) && slotFor(earlier) && !rejects.test(last) &&
      (rejects.test(earlier) || /\b(?:actually|instead|rather)\b/i.test(text)) &&
      windows.filter(key=>has(words[key],last)).length===1;
    const day=dayOffset(text);
    const previous=conversation.pendingAction==='reattempt'?conversation.pendingPayload:conversation.slotDraft;
    if(correction && (dayOffset(last)!==null || day===null || !/\bnot (?:today|tomorrow)\b/i.test(earlier))){
      return candidate(last,language,conversation,day);
    }
    // Keep an unambiguous day only. A follow-up must still produce a new proposal.
    const date=day===null?previous?.date:(!rejects.test(text) && effectiveDayOffset(day)===day &&
      !/\b(?:today|aaj)\b.*\b(?:tomorrow|kal)\b|\b(?:tomorrow|kal)\b.*\b(?:today|aaj)\b/i.test(text)?localDate(day):null);
    conversation.slotDraft=date?{date}:null;
    const copy=copyFor(language);
    const question={en:'Which one time works best — morning, afternoon or evening?',hi:'एक समय चुनें — सुबह, दोपहर या शाम?',hinglish:'Ek time chunein — subah, dopahar ya shaam?',ta:'ஒரு நேரத்தைத் தேர்வு செய்யுங்கள் — காலை, மதியம் அல்லது மாலை?'};
    return {type:'clarify',language,copy,prompt:date?date+' · '+question[language]:copy.askSlot};
  }
  // A correction after a comma or "but" supersedes an earlier unavailable day.
  const parts = text.split(/[,;]|\b(?:but|instead|lekin)\b/i);
  const correction = parts.at(-1);
  if (parts.length > 1 && dayOffset(correction) !== null && /not|nahi|can't|instead|but|rather|nahin|नहीं|இல்லை/i.test(text)) text = correction;
  let offset = dayOffset(text) ?? inheritedDay;
  let slot = slotFor(text);
  const hour=text.match(/\b(?:after|around|at|by|from)?\s*(1[0-2]|[1-9])(?::[0-5]\d)?\s*(am|pm)\b/i);
  if (!slot && hour) {
    const h=Number(hour[1])%12+(hour[2].toLowerCase()==='pm'?12:0);
    if (h>=8 && h<21) slot=h<12?'morning':h<17?'afternoon':'evening';
  }
  if (offset===null && /\b(?:next day|tmrw|tmr|tomorow)\b/i.test(text)) offset=1;
  if (!slot && /\b(?:after work|after office|tonight|after 6 ?pm|raat ko|sham ko)\b/i.test(text)) slot = 'evening';
  if (!slot && /\b(?:before noon|before lunch)\b/i.test(text)) slot = 'morning';
  if (!slot && /\b(?:after lunch|post lunch)\b/i.test(text)) slot = 'afternoon';
  if (offset === null && /\btonight\b/i.test(text)) offset = 0;
  if (offset !== null || slot) {
    const previous = conversation.slotDraft || (conversation.pendingAction === 'reattempt' ? conversation.pendingPayload : null);
    if (/\b(?:not|can't|cannot|nahi|nahin|unavailable)\b|नहीं|முடியாது/i.test(text.split(/[,;]/).at(-1))) {
      conversation.slotDraft = null;
      return {type:'ask_slot',language,copy:copyFor(language)};
    }
    if (offset === null && previous?.date) {
      offset = [0,1,2,3].find(i => effectiveDayOffset(i) === i && localDate(i) === previous.date) ?? null;
    }
    slot ||= previous?.slot;
    const sunday = offset !== null && effectiveDayOffset(offset) !== offset;
    const notice = sunday ? {
      en:'We don’t deliver on Sundays. Monday is the next option.',
      hi:'रविवार को डिलीवरी नहीं होती। अगला विकल्प सोमवार है।',
      hinglish:'Sunday ko delivery nahi hoti. Monday agla option hai.',
      ta:'ஞாயிற்றுக்கிழமை டெலிவரி இல்லை. அடுத்த நாள் திங்கள்.'
    }[language] : '';
    if (offset !== null && effectiveDayOffset(offset)>3) {
      conversation.slotDraft=null;
      return {type:'ask_slot',language,copy:copyFor(language)};
    }
    if (offset === null || !slot) {
      conversation.slotDraft = {slot,date:offset === null ? null : localDate(offset)};
      const prompts = {
        en:['Which day works for you?', 'Would morning, afternoon or evening work best?'],
        hi:['कौन सा दिन ठीक रहेगा?', 'सुबह, दोपहर या शाम?'],
        hinglish:['Kaunsa din theek rahega?', 'Subah, dopahar ya shaam?'],
        ta:['எந்த நாள் வசதியாக இருக்கும்?', 'காலை, மதியம் அல்லது மாலை?']
      };
      return {type:'ask_slot',language,notice,prompt:prompts[language][slot ? 0 : 1],copy:copyFor(language)};
    }
    conversation.slotDraft = null;
    const actualOffset = effectiveDayOffset(offset);
    if (actualOffset > 3) return { type: 'ask_slot', language, copy: copyFor(language) };
    const date = localDate(actualOffset);
    const payload = { date, slot, note: 'Customer confirmed via delivery chat' };
    return { type: 'propose', action: 'reattempt', payload, notice, summary: `${formatSlot(language, actualOffset, slot)} (${date})`, language, copy: copyFor(language) };
  }
  if (conversation.ndr.reason_code === 'COD_NOT_READY' && has(words.prepaid, text)) {
    return { type: 'propose', action: 'prepaid', payload: {}, summary: 'online payment', language, copy: copyFor(language) };
  }
  return null;
}

module.exports = {
  COPY,
  addressField,
  recoverLandmark,
  actionKey,
  classify,
  copyFor,
  dayOffset,
  detectAbuse,
  detectLanguage,
  effectiveDayOffset,
  formatSlot,
  localDate,
  parseAddress,
  positive,
  slotFor
};
