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
    await page.locator('#scenario').selectOption('ADDRESS_ISSUE');
    await page.getByText(/driver couldn’t find/).waitFor();
    await page.locator('#chat-input').fill('police chowki');
    await click('Send');
    await page.getByText(/noted the landmark/).waitFor();
    await page.route('**/api/chat/*',route=>route.fulfill({status:404,json:{error:'Expired'}}));
    await page.reload();
    await page.getByText('Read only',{exact:true}).waitFor();
    await page.getByText(/noted the landmark/).waitFor();
    assert.equal(await page.locator('#chat-form').isVisible(),false);
    await page.unroute('**/api/chat/*');
    await page.setViewportSize({width:1360,height:860});
    await page.goto('http://127.0.0.1:3291/');
    await page.getByRole('button',{name:/Plum/}).click();
    await page.getByText('Address needs checking',{exact:true}).last().waitFor();
    await click('Start chat →');
    await page.getByRole('link',{name:'Customer chat ↗'}).waitFor();
    await click('Take over');
    await page.getByRole('button',{name:'Send reply'}).waitFor();
    await page.locator('#chat-input').fill('Can I help with the address?');
    await click('Send reply');
    await page.locator('.bubble.human').waitFor();
    await page.setViewportSize({width:390,height:820});
    await page.goto(require('node:url').pathToFileURL(require('node:path').resolve('dist/index.html')).href);
    async function type(text) {
      await page.locator('#chat-input').fill(text);
      await page.locator('#chat-input').press('Enter');
    }
    await type('tomorrow');
    await type('after work');
    await type('actually morning');
    await type('yes please');
    await page.locator('#receipt').waitFor();
    assert.match(await page.locator('#receipt').textContent(),/morning/);
    await click('New chat');
    await type('parso shaam');
    await type('haan kar do');
    await page.locator('#receipt').waitFor();
    await page.locator('#scenario').selectOption('ADDRESS_ISSUE');
    await type('Flat 17, Lake Road');
    await type('correct the address');
    await type('police chowki');
    await page.getByText(/six-digit PIN code for this address/).waitFor();
    assert.equal(await page.locator('.calendar').count(),0);
    await type('600020');
    await page.getByText(/landmark police chowki/).waitFor();
    await type('yes');
    await page.locator('#receipt').waitFor();
    assert.match(await page.locator('#receipt').textContent(),/600020/);
    assert.deepEqual(errors,[]);
  } finally {
    app.kill();
    await browser?.close();
  }
}
run();
