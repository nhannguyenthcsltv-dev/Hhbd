import {TIPS,clamp,mix,dist} from './gestures.js';

const TAU=Math.PI*2;
const colors=['#4dfbe0','#2596ff','#7c5bff','#e05bfe','#ff83b3','#57bcff'];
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

export function prism(c,hands,time) {
  const [a,b]=[...hands].sort((u,v)=>u.center.x-v.center.x);
  const x=(a.center.x+b.center.x)*.5, y=(a.center.y+b.center.y)*.5;
  const radius=clamp(dist(a.center,b.center)*.32,22,185);
  const roll=Math.atan2(b.center.y-a.center.y,b.center.x-a.center.x);
  const tilt=clamp(((a.points[8].y-a.center.y)+(b.points[8].y-b.center.y))/(a.scale+b.scale),-1,1)*.52;
  const yaw=time*.00032+(a.points[8].x-a.points[20].x)/(a.scale||1)*.45;
  // One ring per hand. Each fingertip independently stretches its own facet.
  function ring(hand, layer) {
    return TIPS.map((tip,i)=>{
      const p=hand.points[tip], extension=clamp(dist(p,hand.center)/hand.scale,.25,2.4);
      const depth=clamp((p.z||0)/hand.scale,-1.6,1.6);
      const angle=i*TAU/5+yaw+layer*.3+depth*.16;
      const reach=.71+extension*.23;
      return [Math.cos(angle)*reach,Math.sin(angle)*reach,layer*(.55+.12*extension)-depth*.12];
    });
  }
  const xyz=[...ring(a,-1),...ring(b,1),[0,0,-1.38],[0,0,1.38]];
  const v=xyz.map(([u,v,z])=>{
    const depth=v*Math.cos(tilt)+z*Math.sin(tilt),up=z*Math.cos(tilt)-v*Math.sin(tilt);
    const k=radius*3.8/(4.2-depth);
    return {x:x+k*(u*Math.cos(roll)-up*Math.sin(roll)),y:y+k*(u*Math.sin(roll)+up*Math.cos(roll)),z:depth};
  });
  [a,b].forEach((hand,j)=>TIPS.forEach((t,i)=>{
    c.strokeStyle=j?'rgba(255,153,237,.48)':'rgba(112,244,255,.48)';c.lineWidth=1;
    line(c,hand.points[t],v[i+5*j]);
  }));
  const faces=[];
  for(let i=0;i<5;i++){
    const n=(i+1)%5;faces.push([10,i,n],[i,n,i+5],[n,n+5,i+5],[11,n+5,i+5]);
  }
  const sorted=faces.map((f,i)=>({f,i,z:f.reduce((s,j)=>s+v[j].z,0)/3})).sort((a,b)=>a.z-b.z);
  c.save();c.lineJoin='round';
  for(const {f,i,z} of sorted){
    const [a,b,d]=f.map(j=>v[j]);
    const grad=c.createLinearGradient(a.x,a.y,(b.x+d.x)/2+.01,(b.y+d.y)/2);
    grad.addColorStop(0,colors[i%6]);grad.addColorStop(1,colors[(i+2)%6]);
    c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.lineTo(d.x,d.y);c.closePath();
    c.globalAlpha=clamp(.51+z*.22,.3,.86);c.fillStyle=grad;c.fill();
    c.globalAlpha=.76;c.strokeStyle='#c8f5ff';c.lineWidth=1.25;c.stroke();
  }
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

export class Aura {
  particles=[]; bursts=[]; previous=new Map(); lastTime=null;
  ignite(p,kind,size,now) {
    const dark=kind==='ying';
    this.bursts.push({x:p.x,y:p.y,at:now,size,dark});
    for(let i=0;i<65;i++){
      const angle=Math.random()*TAU,v=size*(.7+Math.random()*2.6);
      this.particles.push({x:p.x,y:p.y,dx:Math.cos(angle)*v,dy:Math.sin(angle)*v,
        life:0,max:.45+Math.random()*.8,r:1+Math.random()*3.2,dark,angle});
    }
  }
  draw(c, sources, now) {
    const dt=clamp((now-(this.lastTime??now))/1000,0,.06);
    this.lastTime=now;
    const keys=new Set(sources.map(s=>s.kind));
    for(const k of this.previous.keys()) if(!keys.has(k)) this.previous.delete(k);
    for(const {p,kind,size} of sources){
      const dark=kind==='ying', old=this.previous.get(kind);
      const last=old&&dist(old,p)<200?old:p;
      const n=Math.min(24,Math.ceil(dist(last,p)/4)+Math.ceil(dt*100));
      for(let i=0;i<n;i++){
        const a=Math.random()*TAU,k=Math.random(),r=Math.random()*size*.5,speed=5+Math.random()*30;
        this.particles.push({x:mix(last.x,p.x,k)+Math.cos(a)*r,y:mix(last.y,p.y,k)+Math.sin(a)*r,
          dx:Math.cos(a)*speed,dy:Math.sin(a)*speed-9,life:0,max:1+Math.random()*1.15,r:1+Math.random()*4,dark,angle:a});
      }
      this.previous.set(kind,{...p});
    }
    if(this.particles.length>900)this.particles.splice(0,this.particles.length-900);
    c.save();
    this.particles=this.particles.filter(p=>p.life<p.max);
    for(const p of this.particles){
      p.life+=dt;p.x+=(p.dx+Math.sin(p.angle+p.life*4)*12)*dt;p.y+=p.dy*dt;
      c.globalAlpha=clamp(1-p.life/p.max,0,1);
      const r=p.r*(1+p.life*.65);
      disc(c,p.x,p.y,r+.75,p.dark?'#9b8ab4':'#73788c');
      disc(c,p.x,p.y,r,p.dark?'#12101d':'#fffdf4');
    }
    c.restore();
    this.bursts=this.bursts.filter(b=>now-b.at<720);
    for(const b of this.bursts){
      const t=(now-b.at)/720,r=b.size*(.48+2.35*(1-(1-t)**2));
      c.save();c.globalAlpha=(1-t)**1.4;
      loop(c,b.x,b.y,r,b.dark?'#160c23':'#fffbe8',2.2+4*(1-t));
      loop(c,b.x,b.y,r+2,b.dark?'#c5aacd':'#e5ddba',.9);
      c.restore();
    }
    for(const {p,kind,size} of sources) {
      const dark=kind==='ying',r=size*(1+.05*Math.sin(now*.007));
      const halo=c.createRadialGradient(p.x,p.y,r*.14,p.x,p.y,r*1.4);
      halo.addColorStop(0,dark?'#06040b':'#fff');halo.addColorStop(.58,dark?'rgba(18,7,33,.86)':'rgba(247,241,216,.8)');halo.addColorStop(1,'transparent');
      disc(c,p.x,p.y,r*1.4,halo);
      c.save();c.translate(p.x,p.y);c.rotate(now*.0017*(dark?-1:1));
      for(let i=0;i<4;i++){
        c.rotate(Math.PI/2);c.strokeStyle=dark?'#bba6d7':'#fffbe6';c.lineWidth=1.4;
        c.beginPath();c.ellipse(0,0,r*(1+i*.06),r*.48,.5,-1,2.5);c.stroke();
      }
      c.restore();disc(c,p.x,p.y,r*.23,dark?'#08060e':'#fff');
    }
  }
}

export function bagua(c,s,now) {
  const elapsed=(now-s.at)/1000;
  if(elapsed<0 || elapsed>=4.8)return;
  const radius=s.r*(.68+.32*Math.min(1,elapsed*3));
  c.save();c.translate(s.x,s.y);c.scale(radius,radius);
  c.globalAlpha=Math.min(1,elapsed*5,(4.8-elapsed)*2);
  const glow=c.createRadialGradient(0,0,.55,0,0,1.42);
  glow.addColorStop(0,'rgba(30,23,50,0)');glow.addColorStop(.69,'rgba(176,162,240,.40)');glow.addColorStop(1,'transparent');
  disc(c,0,0,1.42,glow);disc(c,0,0,1,'rgba(13,11,23,.88)');
  c.rotate(elapsed*.20);
  for(const r of [.59,.95,1,1.06])loop(c,0,0,r,'#e8dbbd',.009);
  // Earlier Heaven arrangement, Qian at the top. Bits run from inside outward.
  const trigrams=['111','011','010','001','000','100','101','110'];
  trigrams.forEach((bits,i)=>{
    c.save();c.rotate(i*TAU/8);
    for(let j=0;j<3;j++){
      c.fillStyle='#fff6df';const y=-.69-j*.081;
      if(bits[j]==='1')c.fillRect(-.16,y,.32,.039);
      else {c.fillRect(-.16,y,.126,.039);c.fillRect(.034,y,.126,.039)}
    }
    c.restore();
  });
  c.rotate(elapsed*.53);const r=.52;
  disc(c,0,0,r,'#faf9ef');
  c.beginPath();c.arc(0,0,r,-Math.PI/2,Math.PI/2);c.arc(0,r/2,r/2,Math.PI/2,-Math.PI/2);c.arc(0,-r/2,r/2,Math.PI/2,-Math.PI/2,true);c.fillStyle='#15121c';c.fill();
  disc(c,0,-r/2,r*.14,'#15121c');disc(c,0,r/2,r*.14,'#faf9ef');
  c.restore();
}
