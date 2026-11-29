// Classic worker: the pinned MediaPipe runtime loads its WASM glue with importScripts.
let detector;
self.onmessage=async({data})=>{
  try{
    if(data.base){
      const {HandLandmarker,FilesetResolver}=await import(data.base+'/vision_bundle.mjs');
      const files=await FilesetResolver.forVisionTasks(data.base+'/wasm');
      detector=await HandLandmarker.createFromOptions(files,{canvas:new OffscreenCanvas(1,1),
        baseOptions:{modelAssetPath:data.model},runningMode:'VIDEO',numHands:2});
      self.postMessage({ready:true});return;
    }
    const result=detector.detectForVideo(data.frame,data.at);
    self.postMessage({at:data.at,result:{landmarks:result.landmarks,handedness:result.handedness}});
  }catch(e){self.postMessage({error:String(e)})}
  finally{data.frame?.close()}
};
