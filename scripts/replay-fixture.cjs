const fs=require('node:fs');
const {TmsClient}=require('../src/tms');
if(process.env.NODE_ENV!=='test') throw Error('Test only');
const dir=process.env.DATA_DIR;
const fixtures=JSON.parse(fs.readFileSync(dir+'/fixtures.json'));
const store=require('../src/store');
// Persistence and transport have separate integration tests.
store.save=()=>{};
store.addTimeline=(awb,type,details)=>{(store.state.timelines[awb] ||= []).push({type,...details});};
TmsClient.prototype.request=async function(path,options={}) {
  const url=new URL(path,'http://fixture');
  if(url.pathname==='/v1/ndr') return {items:fixtures.filter(r=>r.awb===url.searchParams.get('awb'))};
  if(url.pathname.startsWith('/v1/pincodes/')) return {serviceable:/^\d{6}$/.test(url.pathname.split('/').pop())};
  if(options.method!=='POST') throw Error('Unexpected request');
  const [, , ,awb,endpoint]=url.pathname.split('/');
  fs.appendFileSync(dir+'/writes',JSON.stringify({awb,path:endpoint,body:options.body,key:options.idempotencyKey})+'\n');
  return {ok:true};
};
