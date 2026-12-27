// Loopback-only simulator. Read the supplied NDR JSONL, never the sample transcripts.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const crypto = require('node:crypto');
const {spawn} = require('node:child_process');
const dir = path.resolve(process.env.PILOT_DIR || 'data/local-pilot');
const rows = fs.readFileSync(process.argv[2] === '-' ? 0 : process.argv[2],'utf8').trim().split(/\r?\n/).map(JSON.parse);
if (!rows.length || rows.some(row=>!row.awb || !row.reason_code)) throw Error('Expected NDR events');
fs.mkdirSync(dir,{recursive:true,mode:0o700});
const shipmentIds=new Set(rows.map(r=>r.awb));
if(shipmentIds.size!==rows.length) throw Error('Expected unique shipment IDs');
fs.writeFileSync(path.join(dir,'pilot-ids.json'),JSON.stringify([...shipmentIds]),{mode:0o600});
const journal=path.join(dir,'sandbox.jsonl');
const writes=fs.existsSync(journal)?fs.readFileSync(journal,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[];
const token=crypto.randomUUID();
const tms=http.createServer(async(req,res)=>{
  const respond=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
  if(req.headers.authorization!=='Bearer '+token) return respond(401,{});
  const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/v1/ndr') {
    const awb=url.searchParams.get('awb');
    if(awb) return respond(200,{items:rows.filter(row=>row.awb===awb)});
    const page=Number(url.searchParams.get('page')||1);
    return respond(200,{items:rows.slice((page-1)*50,page*50),next_page:page*50<rows.length?page+1:null});
  }
  if(url.pathname.startsWith('/v1/pincodes/')) return respond(200,{serviceable:/^[1-9]\d{5}$/.test(url.pathname.split('/').pop())});
  const match=url.pathname.match(/^\/v1\/shipments\/([^/]+)\/(reattempt|address|payment-mode|rto|opt-out)$/);
  if(!match || req.method!=='POST') return respond(404,{});
  if(!shipmentIds.has(decodeURIComponent(match[1]))) return respond(404,{});
  const key=req.headers['idempotency-key'];
  if(!key) return respond(400,{});
  if(!writes.some(w=>w.key===key)){
    let body='';
    for await(const part of req) body+=part;
    const entry={key,awb:decodeURIComponent(match[1]),action:match[2],payload:JSON.parse(body),at:new Date().toISOString()};
    fs.appendFileSync(journal,JSON.stringify(entry)+'\n',{mode:0o600});
    writes.push(entry);
  }
  respond(200,{ok:true});
});
tms.listen(0,'127.0.0.1',()=>{
  const port=process.env.PILOT_PORT||3194;
  const child=spawn(process.execPath,['src/server.js'],{stdio:['ignore','ignore','inherit'],env:{
    REMINDER_DELAY_MS:process.env.REMINDER_DELAY_MS || '',OLLAMA_MODEL:process.env.OLLAMA_MODEL || '',HOST:'127.0.0.1',PORT:String(port),DATA_DIR:dir,TMS_API_KEY:token,LOCAL_PILOT:'true',
    TMS_BASE_URL:'http://127.0.0.1:'+tms.address().port
  }});
  console.log('Local simulator ·',rows.length,'events · http://127.0.0.1:'+port);
  child.on('exit',code=>{tms.close();process.exitCode=code || 0;});
  for(const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>child.kill());
});
