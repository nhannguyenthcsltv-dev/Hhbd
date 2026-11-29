// Keep at most one frame in flight. When detection is slower than the camera,
// send the newest frame when the worker becomes free instead of building lag.
export class InkTracker {
  ready=false; busy=false; disabled=false; latest=null;
  prepare(base,model){
    if(this.worker||this.disabled||!window.Worker||!window.OffscreenCanvas||!window.createImageBitmap)return;
    try{
      const worker=new Worker(new URL('./hand-worker.js?v=flow1',import.meta.url));
      this.worker=worker;
      worker.onerror=()=>{if(worker===this.worker)this.fail()};
      worker.onmessage=({data})=>{
        if(this.worker!==worker)return;
        clearTimeout(this.timeout);
        if(data.error){this.fail();return}
        if(data.ready)this.ready=true;
        else{this.latest=data;this.busy=false}
      };
      worker.postMessage({base,model});
      this.timeout=setTimeout(()=>this.fail(),20000);
    }catch{this.fail()}
  }
  async send(video,at){
    if(!this.ready||this.busy)return;
    const worker=this.worker;
    this.busy=true;this.timeout=setTimeout(()=>this.fail(),2500);
    try{
      const ratio=Math.min(1,640/Math.max(video.videoWidth,video.videoHeight));
      const frame=await createImageBitmap(video,{resizeWidth:Math.max(1,Math.round(video.videoWidth*ratio)),
        resizeHeight:Math.max(1,Math.round(video.videoHeight*ratio)),resizeQuality:'low'});
      if(worker!==this.worker){frame.close();return}
      try{worker.postMessage({at,frame},[frame])}catch(e){frame.close();throw e}
    }catch{if(worker===this.worker)this.fail()}
  }
  take(){const result=this.latest;this.latest=null;return result}
  close(){
    clearTimeout(this.timeout);this.worker?.terminate();this.worker=null;
    this.ready=false;this.busy=false;this.latest=null;
  }
  fail(){this.close();this.disabled=true}
}
