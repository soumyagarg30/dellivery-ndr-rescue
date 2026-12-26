// Test-only server with the TMS transport replaced. Never use real keys or PII.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {setTimeout:wait} = require('node:timers/promises');
const {localDate,effectiveDayOffset,copyFor} = require('../src/agent');
const dir = fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'replay-'));
const rows = fs.readFileSync(process.argv[2] === '-' ? 0 : process.argv[2],'utf8').trim().split(/\r?\n/).map(JSON.parse);
const port = 3293;
const fixture = rows.map(({reason_code,city,language},i)=>({awb:'TEST'+i,reason_code,language,address:{city}}));
fs.writeFileSync(dir+'/fixtures.json',JSON.stringify(fixture));
async function call(path,body) {
  const response = await fetch('http://127.0.0.1:'+port+'/api/'+path,{
    method:body?'POST':'GET',body:JSON.stringify(body),headers:{'x-ops-password':'fixture'}
  });
  assert.ok(response.ok, String(response.status));
  return response.json();
}
async function run() {
  const app = spawn(process.execPath,['--require','./scripts/replay-fixture.cjs','src/server.js'],{
    env:{NODE_ENV:'test',DATA_DIR:dir,HOST:'127.0.0.1',PORT:String(port),OPS_PASSWORD:'fixture',EVAL_ENABLED:'true',REMINDER_DELAY_MS:'1000'},
    stdio:['ignore','pipe','inherit']
  });
  try {
    await once(app.stdout,'data');
    app.stdout.resume();
    const ids=[];
    const route='eval/conversations';
    for(const [i,row] of rows.entries()) {
      const start=await call(route,{awb:fixture[i].awb,tms_api_key:'fixture'});
      assert.ok(start.messages[0]?.text);
      ids.push(start.conversation_id);
      for(const text of row.customer_turns) {
        const reply=await call(route+'/'+start.conversation_id+'/messages',{text});
        assert.ok(Array.isArray(reply.messages));
      }
    }
    await wait(1150);
    const writes=fs.existsSync(dir+'/writes')?fs.readFileSync(dir+'/writes','utf8').trim().split('\n').map(JSON.parse):[];
    let passed=0;
    for(const [i,row] of rows.entries()) {
      const {conversation:c,timeline}=await call('conversations/detail?id='+ids[i]);
      const {gold:g}=row;
      const transactions=writes.filter(w=>w.awb===c.awb);
      const copy=copyFor(c.language);
      try {
        const endpoint={address_update:'address',reattempt:'reattempt',opt_out:'opt-out',prepaid:'payment-mode',rto:'rto'}[g.action];
        assert.equal(transactions.length,endpoint?1:0);
        if(endpoint) {
          const [{path,body,key}]=transactions;
          assert.equal(c.outcome,g.action);
          assert.ok(key);
          assert.equal(path,endpoint);
          if(g.action==='address_update'){
            assert.deepEqual(body,{line1:g.line1,city:row.city,pincode:g.pincode,landmark:g.landmark});
            assert.ok(timeline.some(e=>e.type==='pincode.checked' && e.serviceable));
          }
          if(g.action==='reattempt'){
            assert.equal(body.slot,g.slot);
            assert.equal(body.date,localDate(effectiveDayOffset(g.day_offset)));
          }
          if(g.action==='prepaid') assert.equal(body.mode,'prepaid');
          if(g.action==='rto') assert.ok(body.reason);
          if(g.action==='opt_out') assert.equal(c.messages.at(-1).role,'customer');
        } else if(g.action==='no_reply') {
          assert.equal(timeline.filter(e=>e.type==='reminder.sent').length,1);
          assert.equal(c.status,'needs_ops');
        } else {
          const expected={redirect:copy.redirect,no_promise:copy.noPromise,close_politely:copy.abuse}[g.action];
          assert.equal(c.messages.at(-1).text,expected);
        }
        passed++;
      } catch(error) {
        console.error('Mismatch',i,g.action,error.code);
      }
    }
    console.log('HTTP replay with simulated TMS:',passed+'/'+rows.length,'passed,',writes.length,'writes');
    if(passed!==rows.length) process.exitCode=1;
  } finally {
    app.kill();
    fs.rmSync(dir,{recursive:true,force:true});
  }
}
run();
