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
    browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--use-file-for-fake-audio-capture='+require('node:path').resolve('tests/fixtures/delivery.wav')+'%noloop']});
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
    // Chrome supplies synthetic speech to the real microphone/MediaRecorder path.
    await page.locator("#voice-language").selectOption("english");
    await page.locator('#record-note').click();
    await page.locator('#stop-note').waitFor();
    await new Promise(resolve=>setTimeout(resolve,3400));
    await page.locator('#stop-note').click();
    await page.waitForFunction(()=>document.querySelector('#transcript').value.length>0 ||
      /Couldn’t|No clear/.test(document.querySelector('#note-status').textContent),null,{timeout:195000});
    const transcript=await page.locator('#transcript').inputValue();
    console.log('Synthetic microphone transcript:',transcript,await page.locator('#note-status').textContent());
    assert.equal(await page.locator("#voice-language").inputValue(),"english");
    assert.match(transcript,/tomorrow evening/i);
    await page.locator('#use-transcript').click();
    await page.locator('.bubble.agent').filter({hasText:/evening/i}).waitFor();
    await page.getByRole('button',{name:'Yes',exact:true}).waitFor();
    assert.equal(uploaded,false);
    console.log('Whisper transcribed the request. Agent proposed evening without an audio upload.');
    for(const size of ['tiny','small']){
      if(size==='tiny'){
        await page.route('**/whisper.js*',route=>route.fulfill({contentType:'text/javascript',
          body:fs.readFileSync('public/whisper.js','utf8').replace('whisper-small','whisper-tiny')
            .replace('2d67713f236afa48a18992566e7647f6ca848e13','5332fcc35e32a33b86612b9a57a89be7906102b1')}));
      }else await page.unroute('**/whisper.js*');
      await page.reload();
      for(const [voice,language] of [['Rishi','english'],['Lekha','hindi'],['Vani','tamil']]){
        const wav=fs.readFileSync('tests/fixtures/'+voice+'.wav').toString('base64');
        for(const lang of ['auto',language]){
          const text=await page.evaluate(async({wav,lang})=>{
            const blob=new Blob([Uint8Array.from(atob(wav),c=>c.charCodeAt(0))],{type:'audio/wav'});
            return speechTools.transcribe(blob,lang,()=>{},()=>true);
          },{wav,lang});
          console.log('Fixture',size,voice,lang,text);
        }
      }
    }
  }finally{
    app.kill();
    await browser?.close();
    fs.rmSync(dir,{recursive:true,force:true});
  }
}
run().catch(e=>{console.error(e.message);process.exitCode=1;});
