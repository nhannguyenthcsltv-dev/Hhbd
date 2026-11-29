import {clamp,dist,mix} from './gestures.js?v=flow1';

const forgetMs=430;
function pointBetween(a,b,t){return {x:mix(a.x,b.x,t),y:mix(a.y,b.y,t)}}

// Observations arrive at camera cadence. The brush is sampled on the
// display clock, including while the detector is briefly missing a hand.
export class InkMotion {
  tracks=new Map();
  serial=0;
  observe(sources,at){
    for(const s of sources){
      let track=this.tracks.get(s.kind);
      const gap=track?at-track.at:Infinity;
      if(gap<=0)continue;
      const limit=clamp(65+gap*2.1+Math.max(s.rx,s.ry),120,400);
      if(!track||track.handId!==s.handId||gap>forgetMs||dist(track.b.p,s.p)>limit){
        this.tracks.set(s.kind,{handId:s.handId,segment:++this.serial,a:s,b:s,at,prev:at,
          vx:0,vy:0,interval:40,shown:s,lastDraw:null});
        continue;
      }
      const dx=(s.p.x-track.b.p.x)/gap,dy=(s.p.y-track.b.p.y)/gap;
      const k=clamp(3/Math.max(3,Math.hypot(dx,dy)),0,1);
      track.vx=mix(track.vx,dx*k,.65);track.vy=mix(track.vy,dy*k,.65);
      track.interval=mix(track.interval,clamp(gap,18,100),.28);
      track.prev=track.at;track.at=at;track.a=track.b;track.b=s;
    }
  }
  sample(now){
    const visible=[];
    for(const [kind,t] of this.tracks){
      const age=Math.max(0,now-t.at);
      if(age>=forgetMs){this.tracks.delete(kind);continue}
      const delay=clamp(t.interval*.70,16,56),target=now-delay;
      const u=clamp((target-t.prev)/Math.max(1,t.at-t.prev),0,1);
      const p=pointBetween(t.a.p,t.b.p,u);
      const lead=32*(1-Math.exp(-Math.max(0,target-t.at)/32));
      p.x+=t.vx*lead;p.y+=t.vy*lead;
      const dt=t.lastDraw===null?64:Math.max(0,now-t.lastDraw);
      const speed=Math.hypot(t.vx,t.vy);
      const weight=1-Math.exp(-dt/(speed>.22?19:32));
      const shapeWeight=1-Math.exp(-dt/62);
      t.shown={kind,handId:t.handId,p:pointBetween(t.shown.p,p,weight),
        rx:mix(t.shown.rx,mix(t.a.rx,t.b.rx,u),shapeWeight),
        ry:mix(t.shown.ry,mix(t.a.ry,t.b.ry,u),shapeWeight)};
      t.lastDraw=now;
      visible.push({...t.shown,segment:t.segment,alpha:clamp((forgetMs-age)/230,0,1),fresh:age<135});
    }
    return visible;
  }
}
