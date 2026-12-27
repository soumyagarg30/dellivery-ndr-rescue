// One worker per open chat. Audio is decoded locally and never sent to a model API.
let transcriber;
async function initialize(){
  const {pipeline,env}=await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/dist/transformers.min.js');
  env.allowLocalModels=false;
  env.backends.onnx.wasm.numThreads=1;
  env.backends.onnx.wasm.proxy=false;
  return pipeline('automatic-speech-recognition','Xenova/whisper-small',{
    device:'wasm', dtype:'q8', revision:'2d67713f236afa48a18992566e7647f6ca848e13'
  });
}
self.onmessage=async({data:{id,samples,language}})=>{
  try{
    const model=await (transcriber ||= initialize());
    self.postMessage({id,phase:'listening'});
    const options={task:'transcribe',max_new_tokens:160,do_sample:false};
    if(['english','hindi','tamil'].includes(language))options.language=language;
    const result=await model(samples,options);
    self.postMessage({id,text:result.text.trim()});
  }catch{
    transcriber=null;
    self.postMessage({id,error:true});
  }
};
