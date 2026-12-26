const policies = JSON.parse(process.env.BRAND_POLICIES || '{}');
const languages = ['en','hi','hinglish','ta'];
const actions = ['reattempt','address_update','prepaid','rto'];
for (const policy of Object.values(policies)) {
  for (const [key,allowed] of [['languages',languages],['actions',actions]]) {
    const values = policy[key];
    if (values && (!Array.isArray(values) || !values.length || values.some(v=>!allowed.includes(v)))) {
      throw Error('Invalid brand '+key);
    }
  }
  if (policy.tone && !['standard','friendly'].includes(policy.tone)) throw Error('Invalid brand tone');
}
function policyFor(brand) {
  const p = Object.hasOwn(policies,brand) ? policies[brand] : {};
  return {languages:p.languages || languages,actions:p.actions || actions,tone:p.tone || 'standard'};
}
function costPerChange(conversations,timelines,count,env=process.env) {
  if (!count) return null;
  if (env.COST_PER_RESCUE_INR) return Number(env.COST_PER_RESCUE_INR);
  if (!env.CHANNEL_COST_INR) return null;
  let total=Number(env.PILOT_FIXED_COST_INR || 0);
  for (const c of conversations) {
    total+=c.messages.filter(m=>m.role!=='customer').length*Number(env.CHANNEL_COST_INR);
    for (const event of timelines[c.awb] || []) {
      if(event.type!=='model.classified' || (!event.inputTokens && !event.outputTokens)) continue;
      if (!env.INPUT_INR_PER_MILLION || !env.OUTPUT_INR_PER_MILLION) return null;
      total+=(event.inputTokens*Number(env.INPUT_INR_PER_MILLION)+event.outputTokens*Number(env.OUTPUT_INR_PER_MILLION))/1e6;
    }
  }
  return Math.round(100*total/count)/100;
}
module.exports={policyFor,costPerChange};
