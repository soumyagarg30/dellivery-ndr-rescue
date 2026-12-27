// Store only short-lived voice notes, never live-call audio.
const crypto=require('node:crypto');
const clips=new Map();
const ttl=30*60*1000;
function put(conversation,body){
  if(!['audio/webm','audio/mp4','audio/ogg'].includes(body?.type) ||
     typeof body.data!=='string'||body.data.length>680000)return;
  const bytes=Buffer.from(body.data,'base64');
  const magic=bytes.subarray(0,4).toString('hex');
  if(bytes.length<32 || (body.type==='audio/webm' ? magic!=='1a45dfa3' :
     body.type==='audio/ogg' ? magic!=='4f676753' : bytes.toString('ascii',4,8)!=='ftyp'))return;
  if(clips.size>=60 || [...clips.values()].filter(v=>v.owner===conversation.id).length>=4)return;
  const id=crypto.randomUUID();
  clips.set(id,{owner:conversation.id,bytes,type:body.type});
  setTimeout(()=>clips.delete(id),ttl).unref();
  return id;
}
function get(owner,id){
  const clip=clips.get(id);
  return clip?.owner===owner?clip:null;
}
function purge(owner){
  for(const [id,clip] of clips)if(clip.owner===owner)clips.delete(id);
}
module.exports={put,get,purge};
