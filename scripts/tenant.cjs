const fs=require('node:fs');
const crypto=require('node:crypto');
async function run() {
  const file='data/sandbox.env';
  fs.mkdirSync('data',{recursive:true,mode:0o700});
  if(fs.existsSync(file)) throw Error('Already provisioned');
  const response=await fetch('https://d2fx6o52qv8n2b.cloudfront.net/v1/sandbox/tenants',{
    method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},
    body:JSON.stringify({name:'relay-'+crypto.randomBytes(5).toString('hex')}),signal:AbortSignal.timeout(20000)
  });
  console.log('Tenant HTTP',response.status);
  const data=await response.json().catch(()=>({}));
  if (!response.ok) {
    const message=String(data.error?.message || data.error || data.message || '');
    const reason=['internal server error','internal error','service unavailable','invalid name','tenant limit','unauthorized','rate limit'].find(r=>message.toLowerCase().includes(r));
    console.log('Response category:',reason || 'no recognized diagnostic');
    process.exitCode=1;
    return;
  }
  const key=data.api_key || data.key || data.data?.api_key;
  if(!key || !/^[\w.+=/-]+$/.test(key)) throw Error('Unexpected credentials');
  fs.writeFileSync(file,'TMS_API_KEY='+key+'\n',{flag:'wx',mode:0o600});
  console.log('Saved sandbox credential to ignored file',file);
}
run().catch(()=>{console.error('Provisioning stopped');process.exitCode=1;});
