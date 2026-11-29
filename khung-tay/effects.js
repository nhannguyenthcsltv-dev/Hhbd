import {TIPS,clamp,mix,dist} from './gestures.js?v=flow1';

const TAU=Math.PI*2;

function line(c,a,b){c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke()}
function disc(c,x,y,r,fill){c.beginPath();c.arc(x,y,Math.max(.01,r),0,TAU);c.fillStyle=fill;c.fill()}
function loop(c,x,y,r,color,width=1){c.beginPath();c.arc(x,y,r,0,TAU);c.strokeStyle=color;c.lineWidth=width;c.stroke()}

export function observations(c,hands) {
  for(const hand of hands) {
    c.strokeStyle='rgba(202,244,255,.25)';c.lineWidth=1.35;
    for(const i of TIPS) {
      line(c,hand.points[i-1],hand.points[i]);
      const p=hand.points[i];
      disc(c,p.x,p.y,4.2,'#e5fffe');loop(c,p.x,p.y,7.2,'rgba(120,254,239,.8)');
    }
  }
}

// The projected vertices are the ten tracked fingertips themselves. The depth
// estimates only affect face order and shading, never the screen anchors.
let negativeFrame, grayFrame, lastNegative=-Infinity;
function negative(video,now){
  if(!video?.videoWidth)return null;
  if(!negativeFrame)negativeFrame=document.createElement('canvas');
  if(now-lastNegative<90)return negativeFrame;
  const ratio=Math.min(1,360/Math.max(video.videoWidth,video.videoHeight));
  const w=Math.round(video.videoWidth*ratio),h=Math.round(video.videoHeight*ratio);
  if(negativeFrame.width!==w||negativeFrame.height!==h){negativeFrame.width=w;negativeFrame.height=h}
  const f=negativeFrame.getContext('2d',{willReadFrequently:true});
  f.drawImage(video,0,0,w,h);
  const image=f.getImageData(0,0,w,h),pixels=image.data;
  for(let i=0;i<pixels.length;i+=4){
    const luminance=255-(.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2]);
    pixels[i]=pixels[i+1]=pixels[i+2]=luminance;
  }
  f.putImageData(image,0,0);
  grayFrame??=document.createElement('canvas');
  if(grayFrame.width!==w||grayFrame.height!==h){grayFrame.width=w;grayFrame.height=h}
  const gray=grayFrame.getContext('2d');gray.drawImage(negativeFrame,0,0);
  gray.globalCompositeOperation='difference';gray.fillStyle='white';gray.fillRect(0,0,w,h);gray.globalCompositeOperation='source-over';
  lastNegative=now;return negativeFrame;
}

export function prism(c,hands,now,video,w,h) {
  const [a,b]=[...hands].sort((l,r)=>l.center.x-r.center.x);
  const rings=[a,b].map(hand=>TIPS.map(t=>hand.points[t]));
  const vertices=rings.map((ring,i)=>ring.map(p=>({...p,z:(p.z||0)-[a,b][i].scale*.55})));
  const palette=['38,103,114','68,60,121','70,82,100','117,54,89','34,82,90','55,63,100','80,55,91'];
  const faces=[];
  for(let i=0;i<5;i++){
    const j=(i+1)%5;
    faces.push([vertices[0][i],vertices[1][i],vertices[1][j],vertices[0][j]]);
  }
  faces.push(...vertices);
  const depth=f=>f.reduce((s,p)=>s+p.z,0)/f.length;
  const panels=faces.map((face,id)=>({face,id,z:depth(face)})).sort((a,b)=>b.z-a.z);
  const inverse=negative(video,now);
  c.save();c.lineJoin='round';
  for(const {face,id} of panels){
    c.beginPath();face.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y));c.closePath();
    const frame=id===2?inverse:(id===0&&a.frame&&b.frame?grayFrame:null);
    if(frame&&video){
      c.save();c.clip('evenodd');c.translate(w,0);c.scale(-1,1);c.globalAlpha=id===0?.94:.68;c.drawImage(frame,0,0,w,h);c.restore();
    }
    const [p,q,r]=face;
    const tilt=clamp(Math.abs((q.z-p.z)+(r.z-p.z))*.002,0,.13);
    const grad=c.createLinearGradient(p.x,p.y,r.x+.001,r.y);
    grad.addColorStop(0,'rgba('+palette[id]+','+(.40+tilt)+')');grad.addColorStop(1,'rgba('+palette[id]+',.20)');
    c.fillStyle=grad;c.fill('evenodd');c.strokeStyle='rgba(178,192,210,.26)';c.lineWidth=1;c.stroke();
  }
  c.strokeStyle='rgba(217,227,235,.83)';c.lineWidth=1.6;
  for(let i=0;i<5;i++)line(c,rings[0][i],rings[1][i]);
  c.restore();
}

export function poster(c,w,h) {
  const grad=c.createLinearGradient(0,h*.58,0,h);grad.addColorStop(0,'transparent');grad.addColorStop(1,'rgba(0,0,0,.60)');
  c.fillStyle=grad;c.fillRect(0,h*.58,w,h*.42);
  c.save();c.fillStyle='white';c.textAlign='center';c.textBaseline='alphabetic';
  // The reference spans about 72% of frame width for CINEMA, 35% for ABSOLUTE.
  const type=(word,width,maxHeight,baseline)=>{
    c.font='900 100px Arial, sans-serif';
    const m=c.measureText(word), size=Math.min(width/m.width,maxHeight/(m.actualBoundingBoxAscent||73));
    c.save();c.translate(w/2,baseline);c.scale(width/m.width,size);c.fillText(word,0,0);c.restore();
  };
  type('ABSOLUTE',Math.min(w*.35,h*.64),h*.068,h*.719);
  type('CINEMA',Math.min(w*.72,h*1.34),h*.171,h*.906);
  c.restore();
}

// Reuse two dry-brush stamps. Individual bristles follow the direction of
// the stroke and leave gaps where the paper would catch less pigment.
function brush(dark){
  const tile=document.createElement('canvas');tile.width=tile.height=180;
  const c=tile.getContext('2d'),tone=dark?'15,15,19':'250,248,240';
  let seed=2917;
  function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  const halo=c.createRadialGradient(90,90,2,90,90,88);
  halo.addColorStop(0,'rgba('+tone+',.55)');halo.addColorStop(.64,'rgba('+tone+',.45)');halo.addColorStop(1,'rgba('+tone+',0)');
  c.fillStyle=halo;c.fillRect(0,0,180,180);
  c.lineCap='round';
  for(let i=0;i<930;i++){
    const dy=(rand()*2-1)*83,extent=Math.sqrt(83*83-dy*dy),x=90+(2*rand()-1)*extent;
    const end=Math.min(90+extent,x+2+rand()*39), y=90+dy;
    c.strokeStyle='rgba('+tone+','+(.06+rand()*.22)+')';c.lineWidth=.35+rand()*1.8;
    c.beginPath();c.moveTo(x,y);c.quadraticCurveTo((x+end)/2,y+(rand()-.5)*5,end,y+(rand()-.5)*2);c.stroke();
  }
  return tile;
}
const brushes={};
function stamp(c,kind,p,rx,ry,a,angle=0){
  if(a<=.002)return;
  c.save();c.translate(p.x,p.y);c.rotate(angle);c.globalAlpha*=a;
  brushes[kind]??=brush(kind==='ying');c.drawImage(brushes[kind],-rx,-ry,2*rx,2*ry);c.restore();
}
export function inkSource(hand,kind){
  const xs=hand.points.map(p=>p.x),ys=hand.points.map(p=>p.y);
  const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
  return {kind,handId:hand.id,p:{x:hand.center.x*.65+(x0+x1)*.175,y:hand.center.y*.65+(y0+y1)*.175},rx:(x1-x0)*.66+hand.scale*.24,ry:(y1-y0)*.66+hand.scale*.24};
}

// Cache recent strokes in short time slices. Only new pigment is stamped
// each frame; old strokes fade with a few composites regardless of path length.
export class Ink {
  layers=[]; drops=[]; previous=new Map();
  layer(now,w,h){
    const step=250,index=Math.floor(now/step);
    if(w!==this.w||h!==this.h){this.layers=[];this.previous.clear();this.w=w;this.h=h}
    const slot=index%8;
    let layer=this.layers[slot];
    if(!layer){
      const tile=document.createElement('canvas'),scale=Math.min(1,720/Math.max(w,h));
      tile.width=Math.ceil(w*scale);tile.height=Math.ceil(h*scale);
      const ctx=tile.getContext('2d');ctx.scale(tile.width/w,tile.height/h);
      layer=this.layers[slot]={tile,ctx,index:-1};
    }
    if(layer.index!==index){layer.ctx.clearRect(0,0,w,h);layer.index=index;layer.at=index*step}
    return layer.ctx;
  }
  draw(c,sources,now,opacity,w,h){
    const brushLayer=sources.length?this.layer(now,w,h):null;
    for(const s of sources){
      const previous=this.previous.get(s.kind);
      const old=previous?.segment===s.segment&&now-previous.at<440?previous:null;
      const moved=old?dist(old.p,s.p):0;
      const spacing=Math.max(2,Math.min(s.rx,s.ry)*.16);
      if(!old||moved>=spacing||s.fresh&&now-old.at>130){
        const n=old?Math.max(1,Math.ceil(moved/spacing)):1;
        const angle=old&&moved>2?Math.atan2(s.p.y-old.p.y,s.p.x-old.p.x):-.25;
        for(let i=1;i<=n;i++){
          const u=i/n,p=old?{x:mix(old.p.x,s.p.x,u),y:mix(old.p.y,s.p.y,u)}:s.p;
          const rx=old?mix(old.rx,s.rx,u):s.rx,ry=old?mix(old.ry,s.ry,u):s.ry;
          stamp(brushLayer,s.kind,p,rx*.55,ry*.39,.42*s.alpha,angle);
        }
        let dropAt=old?.dropAt??-Infinity;
        if(s.fresh&&now-dropAt>(moved>7?130:330)){
          dropAt=now;
          const a=Math.random()*TAU,dx=Math.cos(a),dy=Math.sin(a);
          this.drops.push({kind:s.kind,x:s.p.x+dx*s.rx*.68,y:s.p.y+dy*s.ry*.56,
            vx:dx*(12+Math.random()*25),vy:-13+dy*19,r:.9+Math.random()*1.8,at:now,life:650+Math.random()*420});
        }
        this.previous.set(s.kind,{...s,at:now,dropAt});
      }
    }
    c.save();
    for(const layer of this.layers.filter(Boolean).sort((a,b)=>a.index-b.index)){
      const k=clamp(1-(now-layer.at)/1750,0,1);
      if(k>0){c.globalAlpha=opacity*k*k;c.drawImage(layer.tile,0,0,w,h)}
    }
    this.drops=this.drops.filter(d=>now-d.at<d.life);
    for(const d of this.drops){
      const age=(now-d.at)/1000;
      c.globalAlpha=opacity*.82*(1-(now-d.at)/d.life);c.fillStyle=d.kind==='ying'?'#100f13':'#faf8f0';
      c.beginPath();c.ellipse(d.x+d.vx*age,d.y+d.vy*age+64*age*age,d.r,d.r*(1+age*.58),0,0,TAU);c.fill();
    }
    c.globalAlpha=opacity;
    for(const s of sources)stamp(c,s.kind,s.p,s.rx,s.ry,.98*s.alpha);
    c.restore();
  }
}

// Sample just the painted disc of the supplied reference. Fade unpainted gaps
// near the rim so the camera shows through the dry brush edges.
const symbol=document.createElement('canvas'),reference=new Image();
symbol.width=symbol.height=384;
reference.onload=()=>{
  const c=symbol.getContext('2d',{willReadFrequently:true}),n=symbol.width;
  c.drawImage(reference,216,22,384,384,0,0,n,n);
  const img=c.getImageData(0,0,n,n),px=img.data;
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=4*(y*n+x),radius=Math.hypot((x-192)/184,(y-192)/181);
    const paper=px[i]/255;
    const interior=1-clamp((radius-.87)/.105,0,1);
    const edge=1-clamp((radius-.985)/.038,0,1);
    px[i+3]=255*edge*(1-paper*(1-interior));
  }
  c.putImageData(img,0,0);
};
reference.src=new URL('./ink.webp',import.meta.url).href;

export const sealDuration=5600;
const ease=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
export function taiji(c,s,now){
  const age=now-s.at;
  if(age<0||age>=sealDuration)return;
  const join=ease(age/1250),reveal=ease((age-240)/1060);
  const fade=ease((sealDuration-age)/950);
  const rotation=.13*join+.000055*age;
  c.save();c.globalAlpha*=fade;
  // The last two brush positions travel along opposing arcs into the disc.
  for(const [i,src] of (s.origins||[]).entries()){
    const a=Math.atan2(src.p.y-s.y,src.p.x-s.x);
    const target=i?Math.PI*.67:-Math.PI*.33;
    const turn=Math.atan2(Math.sin(target-a),Math.cos(target-a));
    for(let j=0;j<11;j++){
      const u=Math.max(0,join-j*.025),angle=a+u*(turn+.4*Math.sin(Math.PI*u));
      const radius=mix(dist(src.p,s),s.r*.53,u);
      stamp(c,src.kind,{x:s.x+radius*Math.cos(angle),y:s.y+radius*Math.sin(angle)},
        mix(src.rx,s.r*.63,u),mix(src.ry,s.r*.38,u),(1-join)*(j? .065:.84),u*(angle+Math.PI/2));
    }
  }
  c.translate(s.x,s.y);c.rotate(rotation);c.globalAlpha*=reveal*.84;
  const radius=s.r*(.94+.06*join);
  c.drawImage(symbol,-radius,-radius,2*radius,2*radius);c.restore();
}
