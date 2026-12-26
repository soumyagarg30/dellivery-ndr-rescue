// CI-only dependency. The application itself runs without npm packages.
const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
async function run() {
  const app = spawn(process.execPath,['src/server.js'],{env:{...process.env,PORT:'3291',DATA_DIR:require('fs').mkdtempSync('/tmp/relay-ui-'),TMS_API_KEY:'',OPS_PASSWORD:'',NODE_ENV:'test',HOST:'127.0.0.1'}});
  let browser;
  try {
    await once(app.stdout,'data');
    browser = await chromium.launch({channel:'chrome',headless:true});
    const page = await browser.newPage({viewport:{width:390,height:800}});
    const errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(10000);
    const click = name=>page.getByRole('button',{name,exact:true}).click();
    await page.goto('http://127.0.0.1:3291/');
    await click('Try chatbot ↗');
    await page.locator('.calendar button').last().click();
    await click('morning');
    await click('Change');
    await page.locator('.calendar button').last().click();
    await click('evening');
    await click('Yes');
    await page.getByText('Conversation closed',{exact:true}).waitFor();
    await page.goto('http://127.0.0.1:3291/');
    await click('Try chatbot ↗');
    await click('Talk to a person');
    await page.getByText('Support team',{exact:true}).waitFor();
    await page.locator('#chat-input').fill('STOP');
    await click('Send');
    await page.getByText('Conversation closed',{exact:true}).waitFor();
    assert.deepEqual(errors,[]);
  } finally {
    app.kill();
    await browser?.close();
  }
}
run();
