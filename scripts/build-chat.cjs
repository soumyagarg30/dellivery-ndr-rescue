const fs=require('node:fs');
const read=file=>fs.readFileSync(file,'utf8');
// Exclude the Node-only write key helper. No server code, keys or fixture data.
const agent=read('src/agent.js').replace("const crypto = require('node:crypto');",'')
  .replace(/function actionKey[\s\S]*?(?=function localDate)/,'').replace('  actionKey,','');
const source = [
  'const practiceAgent = (()=>{const module={exports:{}};',
  agent,'return module.exports;})();',read('scripts/offline-chat.js'),read('public/speech.js'),read('public/notes.js'),read('public/chat.js')
].join('\n').replace('/van.svg','data:image/svg+xml;base64,'+fs.readFileSync('public/van.svg').toString('base64'));
const page=read('public/chat.html').replace('<script src="/speech.js" defer></script>','').replace('<script src="/notes.js" defer></script>','').replace('<script src="/device.js" defer></script>','').replace('<script src="/voice.js" defer></script>','')
  .replace('<link rel="stylesheet" href="/chat.css">',()=>'<style>'+read('public/chat.css')+'</style>')
  .replace('<script src="/chat.js" defer></script>',()=>'<script>'+source+'</script>')
  .replace('Never share an OTP or PIN. Send STOP to opt out.','Practice only · No real delivery changes. Use fictional details.');
fs.mkdirSync('dist',{recursive:true});
fs.writeFileSync('dist/index.html',page);
fs.copyFileSync('scripts/desk.html','dist/desk.html');

fs.copyFileSync('public/whisper.js','dist/whisper.js');
