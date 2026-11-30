import {clamp, dist} from './gestures.js?v=jump1';

export const holdMs=2000;

// Measure reach and finger order in the hand's own frame. Screen X/Y order
// alone changes with handedness and wrist rotation.
export function twoFingerSign(hand,face){
  const {points:p,scale:s,fingers}=hand;
  const i=p[8],m=p[12];
  const bx=(p[5].x+p[9].x)/2,by=(p[5].y+p[9].y)/2;
  const vx=bx-p[0].x,vy=by-p[0].y,len=Math.hypot(vx,vy);
  if(len<s*.22)return null;
  const along=(a,b)=>((a.x-b.x)*vx+(a.y-b.y)*vy)/len;
  const across=(a,b)=>((a.y-b.y)*vx-(a.x-b.x)*vy)/len;
  const baseGap=across(p[9],p[5]);
  const order=Math.sign(baseGap);
  const tipGap=across(m,i)*order;
  const crossed=Math.abs(baseGap)>.075*s&&
    (tipGap<-.035*s||across(p[11],p[7])*order<-.045*s);
  const reachI=along(i,p[5]),reachM=along(m,p[9]);
  const extendsPair=Math.max(reachI,reachM)>s*.47&&Math.min(reachI,reachM)>s*.12;
  if(!extendsPair||dist(i,m)>s*(crossed?.95:.68))return null;
  const openPalm=fingers[2]&&fingers[3]&&along(p[16],p[13])>s*.53&&along(p[20],p[17])>s*.42;
  if(openPalm&&!crossed)return null;

  // Crossed landmarks take priority over proximity to the face. A parallel
  // pair must actually project onto the forehead to count as a teleport.
  if(crossed)return 'domain';
  if(face){
    const touches=tip=>Math.abs(tip.x-face.x)<face.w*.53&&
      tip.y>face.y-face.h*.77&&tip.y<face.y-face.h*.10;
    if(touches(i)&&touches(m)&&dist(i,m)<=s*.5&&fingers[0]&&fingers[1])return 'touch';
  }
  // One tip can hide the other when the cross points toward the lens.
  return tipGap<Math.abs(baseGap)+s*.15?'domain':null;
}

export function speedLines(ctx,x,y,width,height,age){
  ctx.save();ctx.translate(x,y);ctx.scale(width,height);
  const pulse=.97+.03*Math.cos(age*.023);
  ctx.scale(pulse,1);
  const peaks=[.17,.32,.25,.48,.37,.64,.49,.74,.58,.96,.66,.82,.52,.72,.39,.59,.26,.40];
  ctx.lineJoin='round';ctx.lineCap='round';
  for(let i=0;i<peaks.length-1;i++){
    const u=i/(peaks.length-1)-.5, v=(i+1)/(peaks.length-1)-.5;
    const top=-peaks[i]*.52, bottom=peaks[peaks.length-1-i]*.50;
    const jitter=.004*Math.sin(i*2.71+age*.012);
    ctx.beginPath();ctx.moveTo(u+jitter,bottom);ctx.lineTo(u+.012,top);
    ctx.lineTo(v-.012,-peaks[i+1]*.52+.12);ctx.lineTo(u+.020,top+.14);
    ctx.closePath();ctx.fillStyle='rgba(12,12,17,.94)';ctx.fill();
    ctx.beginPath();ctx.moveTo(u+.012,top);ctx.lineTo(v+jitter,bottom*.84);
    ctx.strokeStyle='rgba(23,22,27,.85)';ctx.lineWidth=.008;ctx.stroke();
  }
  ctx.restore();
}

function surface(w,h){
  const c=document.createElement('canvas');c.width=w;c.height=h;return c;
}
function mirroredStill(video){
  const frame=surface(video.videoWidth,video.videoHeight),c=frame.getContext('2d');
  c.translate(frame.width,0);c.scale(-1,1);c.drawImage(video,0,0);
  return frame;
}
function sameRoom(reference,frame,mask){
  if(!reference || reference.low.length!==frame.length)return false;
  let matched=0,total=0;
  for(let i=0;i<mask.length;i+=13){
    if(mask[i])continue;
    const k=i*4,r=reference.low;
    if(Math.abs(r[k]-frame[k])+Math.abs(r[k+1]-frame[k+1])+Math.abs(r[k+2]-frame[k+2])<67)matched++;
    total++;
  }
  return total>=30 && matched/total>.86;
}
function fallbackMask(x,y,f,hand,w,h){
  const dx=(x-f.x)/f.w,dy=(y-f.y)/f.h;
  if((dx/.68)**2+((dy+.12)/.9)**2<1)return 1;
  if(dy>.42 && Math.abs(dx)<Math.min(1.82,.48+1.6*(dy-.42)))return 1;
  // Include the forearm on the side that performed the gesture.
  if(hand){
    const ax=hand.x,ay=hand.y,bx=ax+(ax>f.x?1:-1)*f.w*1.45,by=Math.min(h,ay+f.h*1.85);
    const t=clamp(((x-ax)*(bx-ax)+(y-ay)*(by-ay))/((bx-ax)**2+(by-ay)**2||1),0,1);
    if(Math.hypot(x-ax-t*(bx-ax),y-ay-t*(by-ay))<f.w*.38)return 1;
  }
  return 0;
}

// Use only the connected foreground around the performer. Another person on
// the other side of the room remains in the captured frame.
function performer(mask,w,h,face){
  let seed=-1,best=Infinity;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x;
    if(mask[i]&&Math.abs(x-face.x)<face.w*.57&&Math.abs(y-face.y)<face.h*.6){
      const d=(x-face.x)**2+(y-face.y)**2;if(d<best){best=d;seed=i}
    }
  }
  if(seed<0)return null;
  const chosen=new Uint8Array(mask.length),queue=new Int32Array(mask.length);
  let n=1;chosen[seed]=1;queue[0]=seed;
  for(let k=0;k<n;k++){
    const i=queue[k],x=i%w;
    for(const j of [x>0?i-1:-1,x<w-1?i+1:-1,i-w,i+w]){
      if(j>=0&&j<mask.length&&mask[j]&&!chosen[j]){chosen[j]=1;queue[n++]=j}
    }
  }
  return chosen;
}

// Extend real background colours into unseen regions. Previously observed
// background pixels take priority over interpolation.
function fillRoom(rgb,mask,old,seen,w,h,now){
  // Build a pyramid of premultiplied background samples. At each scale,
  // fill missing detail from the coarser level, avoiding hard copied bands.
  let layer=surface(w,h);
  const c=layer.getContext('2d');
  const pixels=new Uint8ClampedArray(rgb);
  for(let i=0;i<mask.length;i++){
    if(!mask[i])continue;
    if(seen[i]&&now-seen[i]<30000)pixels.set(old.subarray(4*i,4*i+4),4*i);
    else pixels[4*i+3]=0;
  }
  c.putImageData(new ImageData(pixels,w,h),0,0);
  const levels=[layer];
  while(layer.width>1||layer.height>1){
    const smaller=surface(Math.ceil(layer.width/2),Math.ceil(layer.height/2));
    smaller.getContext('2d').drawImage(layer,0,0,smaller.width,smaller.height);
    levels.push(smaller);layer=smaller;
  }
  const base=layer.getContext('2d'),sample=base.getImageData(0,0,1,1).data;
  base.fillStyle=sample[3]?'rgb('+Array.from(sample.slice(0,3)).join(',')+')':'#787878';
  base.fillRect(0,0,1,1);
  for(let i=levels.length-2;i>=0;i--){
    const finer=levels[i],ctx=finer.getContext('2d');
    ctx.globalCompositeOperation='destination-over';
    ctx.drawImage(layer,0,0,finer.width,finer.height);layer=finer;
  }
  return layer;
}

export class Jump {
  constructor(){this.reset()}
  reset(){
    this.shot=null;this.heldAt=null;this.lastTouch=-Infinity;this.latched=false;
    this.emptyRoom=null;this.small=null;this.history=null;this.seen=null;this.sampledAt=-Infinity;
  }
  frame(source,mirrored=false){
    const width=source.videoWidth||source.width,height=source.videoHeight||source.height;
    const k=Math.min(1,240/Math.max(width,height));
    const w=Math.max(1,Math.round(width*k)),h=Math.max(1,Math.round(height*k));
    if(this.small?.width!==w||this.small.height!==h){
      this.small=surface(w,h);this.history=new Uint8ClampedArray(4*w*h);this.seen=new Float64Array(w*h);
    }
    const c=this.small.getContext('2d',{willReadFrequently:true});
    c.setTransform(mirrored?1:-1,0,0,1,mirrored?0:w,0);c.drawImage(source,0,0,w,h);
    return c.getImageData(0,0,w,h);
  }
  mask(segmenter){
    let out=null;
    if(segmenter)segmenter.segment(this.small,result=>{
      const m=result.confidenceMasks?.at(-1);if(!m)return;
      const confidence=m.getAsFloat32Array(),w=this.small.width,h=this.small.height;
      out=new Uint8Array(w*h);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        out[y*w+x]=confidence[Math.floor(y*m.height/h)*m.width+Math.floor(x*m.width/w)]>.18?1:0;
      }
    });
    return out;
  }
  sample(video,segmenter,now,emptyView){
    if(!segmenter||now-this.sampledAt<1200)return;
    this.sampledAt=now;
    const frame=this.frame(video),mask=this.mask(segmenter);if(!mask)return;
    if(emptyView && mask.reduce((n,v)=>n+v,0)<mask.length*.005){
      this.emptyRoom={frame:mirroredStill(video),low:frame.data};
    }
    const w=frame.width;
    for(let i=w+1;i<mask.length-w-1;i++){
      if(mask[i]||mask[i-1]||mask[i+1]||mask[i-w]||mask[i+w])continue;
      this.history.set(frame.data.subarray(i*4,i*4+4),i*4);this.seen[i]=now;
    }
  }
  trigger(touch,now,id){
    if(touch){
      if(now-this.lastTouch>280||id!==this.touchId)this.heldAt=null;
      this.touchId=id;
      this.lastTouch=now;this.heldAt??=now;
      if(!this.latched&&now-this.heldAt>=420){this.latched=true;return true}
    }else{
      this.heldAt=null;
      if(now-this.lastTouch>=350)this.latched=false;
    }
    return false;
  }
  capture(video,segmenter,face,hand,viewW,viewH){
    const frozen=mirroredStill(video);
    // Derive the mask and the scene from exactly the same captured frame.
    const img=this.frame(frozen,true),{width:w,height:h}=img;
    const at={x:face.x*w/viewW,y:face.y*h/viewH,w:face.w*w/viewW,h:face.h*h/viewH};
    const palm=hand&&{x:hand.x*w/viewW,y:hand.y*h/viewH};
    let modelMask;
    try{modelMask=this.mask(segmenter)}catch{modelMask=null}
    let silhouette=modelMask&&performer(modelMask,w,h,at);
    if(!silhouette){
      silhouette=new Uint8Array(w*h);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++)silhouette[y*w+x]=fallbackMask(x,y,at,palm,w,h);
    }
    const cut=surface(w,h),cutCtx=cut.getContext('2d',{willReadFrequently:true});
    const matte=cutCtx.createImageData(w,h);
    for(let i=0;i<silhouette.length;i++){
      matte.data[i*4+3]=silhouette[i]?255:0;
    }
    cutCtx.putImageData(matte,0,0);
    const padded=surface(w,h),p=padded.getContext('2d',{willReadFrequently:true});
    for(const [dx,dy] of [[0,0],[-2,0],[2,0],[0,-2],[0,2],[-1,-1],[1,-1],[1,1],[-1,1]])p.drawImage(cut,dx,dy);
    const expanded=p.getImageData(0,0,w,h);
    const mask=silhouette.map((v,i)=>expanded.data[4*i+3]>0?1:0);
    const cleaned=surface(frozen.width,frozen.height),cc=cleaned.getContext('2d');
    cc.drawImage(frozen,0,0);
    if(sameRoom(this.emptyRoom,img.data,mask)){
      cc.save();cc.globalCompositeOperation='destination-out';cc.drawImage(padded,0,0,cleaned.width,cleaned.height);
      cc.globalCompositeOperation='destination-over';cc.drawImage(this.emptyRoom.frame,0,0,cleaned.width,cleaned.height);cc.restore();
    }else{
      const patch=fillRoom(img.data,mask,this.history,this.seen,w,h,performance.now());
      const pc=patch.getContext('2d');pc.globalCompositeOperation='destination-in';pc.drawImage(padded,0,0);
      cc.drawImage(patch,0,0,cleaned.width,cleaned.height);
    }
    this.shot={frozen,cleaned,at:performance.now(),x:face.x/viewW,
      y:clamp((face.y+face.h*.50)/viewH,.10,.90),width:clamp(face.w/viewW*.95,.09,.42),
      height:clamp(face.h/viewH*2.8,.34,1)};
  }
  draw(c,w,h,now){
    const s=this.shot,age=Math.max(0,now-s.at);
    c.drawImage(s.frozen,0,0,w,h);
    c.save();c.globalAlpha=clamp(age/130,0,1);c.drawImage(s.cleaned,0,0,w,h);
    speedLines(c,s.x*w,s.y*h,s.width*w,s.height*h,age);c.restore();
  }
}
