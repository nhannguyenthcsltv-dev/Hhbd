const clips={domain:'1.m4a',blast:'loud-explosion.mp3',cinema:'absolute-cinema-meme.mp3',teleport:'goku-teleport-sound.mp3'};
export class GestureSounds {
  pending=new Map();serial=0;
  unlock(){
    const Audio=window.AudioContext||window.webkitAudioContext;
    if(!Audio)return;
    this.ctx??=new Audio();
    this.ctx.resume().catch(()=>{});
    for(const [key,file] of Object.entries(clips)){
      if(this.pending.has(key))continue;
      const audio=fetch(new URL(file,import.meta.url)).then(r=>{
        if(!r.ok)throw Error('audio');return r.arrayBuffer();
      }).then(bytes=>this.ctx.decodeAudioData(bytes)).catch(()=>{this.pending.delete(key);return null});
      this.pending.set(key,audio);
    }
  }
  stop(){
    this.serial++;
    if(this.source){this.source.onended=null;this.source.stop();this.source.disconnect();this.source=null}
  }
  async play(key){
    this.stop();const serial=this.serial,buffer=await this.pending.get(key);
    if(!buffer||serial!==this.serial||this.ctx?.state!=='running')return;
    const source=this.ctx.createBufferSource();source.buffer=buffer;source.connect(this.ctx.destination);
    source.onended=()=>{source.disconnect();if(this.source===source)this.source=null};
    this.source=source;source.start();
  }
}
