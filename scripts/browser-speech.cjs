// Optional network integration test. The fixture is generated speech, not a customer.
const {chromium}=require('playwright-core');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const dir=fs.mkdtempSync('/tmp/relay-speech-');
async function run(){
  const app=spawn(process.execPath,['src/server.js'],{env:{...process.env,TMS_API_KEY:'',PORT:'3296',HOST:'127.0.0.1',DATA_DIR:dir,NODE_ENV:'test',OPS_PASSWORD:''}});
  let browser;
  try{
    await once(app.stdout,'data');
    browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
    const page=await browser.newPage();
    page.on('pageerror',e=>console.error(e.name,e.message.slice(0,150)));
    page.on('requestfailed',r=>console.error('failed',new URL(r.url()).hostname,r.failure()?.errorText));
    page.on('response',r=>{if(r.status()>=400)console.error('HTTP',r.status(),new URL(r.url()).hostname);});
    page.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,150));});
    let uploaded=false;
    page.on('request',r=>{if(r.url().endsWith('/notes'))uploaded=true;});
    await page.goto('http://127.0.0.1:3296/chat.html');
    await page.locator('#chat-input:enabled').waitFor();
    await page.locator('#shipment-id').filter({hasText:'DEMO-'}).waitFor();
    // Feed a known waveform through the same decoder and Whisper worker used by the recorder.
    const transcript=await page.evaluate(async base64=>{
      const blob=new Blob([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))],{type:'audio/wav'});
      return speechTools.transcribe(blob,'auto',()=>{},()=>true);
    },fs.readFileSync('tests/fixtures/delivery.wav').toString('base64'));
    console.log('Synthetic speech:',transcript);
    assert.match(transcript,/tomorrow evening/i);
    await page.locator('#record-note').click();
    await page.locator('#stop-note').waitFor();
    await new Promise(resolve=>setTimeout(resolve,650));
    await page.locator('#stop-note').click();
    await page.locator('#transcript').fill(transcript);
    await page.locator('#use-transcript').click();
    await page.locator('.bubble.agent').filter({hasText:/evening/i}).waitFor();
    await page.getByRole('button',{name:'Yes',exact:true}).waitFor();
    assert.equal(uploaded,false);
    console.log('Whisper transcribed the request. Agent proposed evening without an audio upload.');
  }finally{
    app.kill();
    await browser?.close();
    fs.rmSync(dir,{recursive:true,force:true});
  }
}
run().catch(e=>{console.error(e.message);process.exitCode=1;});
