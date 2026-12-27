// CI walkthrough with an isolated two-shipment feed. No pack records are published.
const {chromium}=require('playwright-core');
const fs=require('node:fs');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {setTimeout:wait}=require('node:timers/promises');
const assert=require('node:assert/strict');
async function run(){
  const dir=fs.mkdtempSync('/tmp/relay-picker-');
  const base='http://127.0.0.1:3294';
  const app=spawn(process.execPath,['scripts/local-pilot.cjs','-'],{env:{...process.env,REMINDER_DELAY_MS:'500',PILOT_PORT:'3294',PILOT_DIR:dir,OLLAMA_MODEL:''},stdio:['pipe','ignore','inherit']});
  app.stdin.end([
    {awb:'TEST-1',brand:'Oak',reason_code:'ADDRESS_ISSUE',customer:{preferred_language:'ta'},address:{city:'Chennai'}},
    {awb:'TEST-2',brand:'Pine',reason_code:'COD_NOT_READY',customer:{preferred_language:'en'},address:{city:'Delhi'}}
  ].map(x=>JSON.stringify(x)).join('\n'));
  let browser;
  try {
    for(let i=0;i<80;i++){
      const data=await fetch(base+'/api/ndr').then(r=>r.json()).catch(()=>null);
      if(data?.events.length===2) break;
      await wait(100);
    }
    browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
    const desk=await browser.newPage();
    desk.setDefaultTimeout(12000);
    await desk.route('**/api/ndr',route=>route.fulfill({json:{events:[],source:'tms',feed:{running:true}}}),{times:1});
    await desk.goto(base);
    await desk.getByText('Loading the first shipments.',{exact:false}).waitFor();
    assert.equal(await desk.locator('#status-filter').isDisabled(),true);
    await desk.locator('#status-filter').selectOption('all');
    assert.equal(await desk.locator('[data-awb]').count(),2);
    await desk.locator('[data-awb="TEST-2"]').click();
    await desk.locator('#settings-button').click();
    await desk.getByText('Pilot simulator',{exact:true}).waitFor();
    assert.equal(await desk.locator('#settings-dialog input:visible').count(),0);
    await desk.locator('#dismiss-settings').click();
    const [chat]=await Promise.all([desk.context().waitForEvent('page'),desk.locator('#try-chat').click()]);
    chat.setDefaultTimeout(12000);
    await chat.locator('#shipment-id').filter({hasText:'TEST-2'}).waitFor();
    assert.match(await chat.locator('#chat-body h1').textContent(),/Pine/);
    await chat.getByRole('button',{name:'Pay online'}).click();
    await chat.getByRole('button',{name:'Yes',exact:true}).click();
    await chat.locator('#receipt').waitFor();
    await desk.bringToFront();
    await desk.locator('.outcome').waitFor();
    assert.match(await desk.locator('.outcome').textContent(),/Prepaid requested/);
    const entry=JSON.parse(fs.readFileSync(dir+'/sandbox.jsonl','utf8'));
    assert.equal(entry.awb,'TEST-2');
    assert.equal(entry.action,'payment-mode');
    await chat.goto(base+'/chat.html');
    await chat.locator('#pick-language').selectOption('ta');
    await chat.locator('#shipments a').first().click();
    await chat.locator('.bubble.agent').nth(1).waitFor();
    assert.equal(await chat.locator('.bubble.agent').count(),2);
    assert.match(await chat.locator('.bubble.agent').first().textContent(),/[஀-௿]/);
    await desk.bringToFront();
    await desk.locator('[data-awb="TEST-1"]').click();
    await desk.getByText(/Eligible for one follow-up/).waitFor();
    await desk.locator('#call-customer').click();
    await chat.bringToFront();
    await chat.getByRole('button',{name:'ஏற்க'}).click();
    await chat.getByText('Voice connected',{exact:false}).waitFor({timeout:20000});
    await chat.getByRole('button',{name:'Mute',exact:true}).click();
    await chat.getByRole('button',{name:'Unmute',exact:true}).click();
    await chat.getByRole('button',{name:'End call'}).click();
    await desk.bringToFront();
    await desk.locator('#voice-bar').waitFor({state:'hidden'});
    await desk.getByText(/Follow-up call already attempted/).waitFor();
    assert.ok(await desk.locator('#call-customer').isVisible());
    await chat.bringToFront();
    await chat.getByRole('button',{name:'Record voice note'}).click();
    await chat.getByText(/Recording ·/).waitFor();
    await wait(700);
    await chat.getByRole('button',{name:'Stop recording'}).click();
    await chat.locator('#note-preview').waitFor();
    chat.once('dialog',dialog=>dialog.accept());
    await chat.getByRole('button',{name:'Send audio to desk'}).click();
    await chat.locator('.customer audio').waitFor();
    await desk.bringToFront();
    const clip=desk.locator('.customer audio');
    await clip.waitFor();
    const media=await fetch(base+await clip.getAttribute('src'));
    assert.ok(media.ok && (await media.arrayBuffer()).byteLength>32);
    await desk.getByRole('button',{name:'Resume AI assistant'}).click();
    await desk.getByRole('button',{name:'Take over'}).waitFor();
    await desk.getByText(/Sandbox test available now/).waitFor();
    desk.once('dialog',dialog=>dialog.accept());
    await desk.locator('#call-customer').click();
    await chat.bringToFront();
    await chat.getByRole('button',{name:'நிராகரி'}).click();
    await desk.bringToFront();
    await desk.locator('#voice-bar').waitFor({state:'hidden'});
    assert.equal((await (await fetch(base+'/api/metrics')).json()).contacted,2);
  } finally {
    await browser?.close();
    if(app.exitCode===null){const exit=once(app,'exit'); app.kill(); await exit;}
    fs.rmSync(dir,{recursive:true,force:true});
  }
}
run();
