const bg=new Image(); bg.src=new URL('./domain.jpg',import.meta.url);
const mask=document.createElement('canvas'), sample=document.createElement('canvas');
const limit=n=>Math.max(0,Math.min(1,n)), distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const blend=(a,b,p)=>({x:a.x+(b.x-a.x)*p,y:a.y+(b.y-a.y)*p});
const colors={red:'255,28,64',blue:'35,103,255',purple:'174,53,255'};
function orb(c,p,r,color,t){
  c.save();c.translate(p.x,p.y);
  const g=c.createRadialGradient(-r*.12,-r*.12,0,0,0,r*1.7);
  [[0,'255,249,255',1],[.18,color,1],[.48,color,.95],[.61,color,.48],[1,color,0]].forEach(([k,rgb,a])=>g.addColorStop(k,'rgba('+rgb+','+a+')'));
  c.fillStyle=g;c.fillRect(-2*r,-2*r,4*r,4*r);
  c.rotate(t*.002);c.strokeStyle='rgba(255,230,255,.8)';c.lineWidth=Math.max(1,r*.026);
  for(let i=0;i<4;i++){c.rotate(Math.PI/2);c.beginPath();c.ellipse(0,0,r*1.18,r*.57,.4,.5,2.8);c.stroke()}
  c.restore();
}
function damage(){
  const layer=document.createElement('canvas');Object.assign(layer.style,{position:'fixed',inset:0,width:'100vw',height:'100vh',pointerEvents:'none',zIndex:2147483647});
  layer.setAttribute('aria-hidden','true');document.body.append(layer);
  const c=layer.getContext('2d');let seed=705;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const edges=Array.from({length:72},()=>.84+.24*random());
  const rays=Array.from({length:21},(_,i)=>({a:i*.3+random()*.13,k:.72+random()*.67}));
  return {layer,draw(elapsed){
    const w=innerWidth,h=innerHeight;
    if(layer.width!==w||layer.height!==h){layer.width=w;layer.height=h}
    c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,w,h);c.translate(w/2,h/2);
    c.globalAlpha=limit((5000-elapsed)/480);
    const grow=1-Math.exp(-elapsed/85),r=Math.min(w,h)*.25*grow;
    c.strokeStyle='#bba4df';c.lineWidth=1.6;
    for(const {a,k} of rays){
      c.save();c.rotate(a);const end=Math.hypot(w,h)*.62*k*grow;
      c.beginPath();c.moveTo(0,0);c.lineTo(end*.4,7*k);c.lineTo(end*.58,-13*k);c.lineTo(end,3*k);c.moveTo(end*.58,-13*k);c.lineTo(end*.68,-end*.09);c.stroke();c.restore();
    }
    c.beginPath();edges.forEach((k,i)=>{const a=i*2*Math.PI/edges.length;c.lineTo(Math.cos(a)*r*k,Math.sin(a)*r*k)});c.closePath();
    c.shadowColor='#ac51ff';c.shadowBlur=24;c.fillStyle='#060209';c.fill();c.stroke();c.shadowBlur=0;
    if(elapsed<450){c.globalAlpha=.65*(1-elapsed/450);c.strokeStyle='#dfb2ff';c.lineWidth=16*(1-elapsed/450);c.beginPath();c.arc(0,0,Math.hypot(w,h)*elapsed/660,0,2*Math.PI);c.stroke()}
  }};
}
export class Domain{
  constructor(play){this.play=play;this.reset()}
  reset(){this.breakage?.layer.remove();this.breakage=null;this.phase='ready';this.fireQueued=false;this.red=this.blue=false;this.poses={};this.tip=null;this.lastMask=-Infinity;this.hasMask=false}
  observe(hands,face,w,h,t){
    this.body=face?{x:face.x/w,y:limit((face.y+face.h*.7)/h)}:{x:.5,y:.55};
    for(const hand of hands){
      const {points:p,scale:s,fingers:f}=hand;
      if((f[0]||f[1])&&Math.min(p[8].y,p[12].y)<p[9].y-s*.24&&distance(p[8],p[12])<s*.88&&(!f[2]&&!f[3]))this.poses.domain=t;
      if(!hand.open&&(distance(p[4],p[12])<s*.78||distance(p[4],p[8])<s*.62||hand.frame)){
        this.poses.hollow=t;const tip=f[0]?p[8]:p[12];const dest={x:tip.x/w,y:tip.y/h};this.tip=this.tip?blend(this.tip,dest,.65):dest;
      }
    }
    if(hands.length===2&&distance(hands[0].center,hands[1].center)<2.05*Math.max(...hands.map(a=>a.scale)))this.poses.join=t;
  }
  command(word,t){
    const recent=k=>t-(this.poses[k]??-Infinity)<2500;
    if(word==='domain'&&this.phase==='ready'&&recent('domain')){this.phase='open';this.opened=t;this.origin=this.body;this.play('domain')}
    else if(['red','blue'].includes(word)&&this.phase==='open'&&recent('join')){if(!this[word])this[word]=t}
    else if(word==='hollow'&&this.phase==='open'&&this.red&&this.blue&&recent('hollow')){this.phase='merge';this.start=t}
    else if(word==='purple'&&this.phase==='merge'){this.fireQueued=true}
  }
  draw(c,w,h,t,video,segmenter){
    if(this.phase==='ready'){this.fireQueued=false;return}
    if(this.phase==='broken'){
      if(t-this.start>=5000){this.reset();return}
      this.breakage.draw(t-this.start);return;
    }
    const o={x:this.origin.x*w,y:this.origin.y*h},r=Math.hypot(w,h)*limit((t-this.opened)/1450);
    c.save();c.beginPath();c.arc(o.x,o.y,r,0,Math.PI*2);c.clip();
    if(bg.naturalWidth){const k=Math.max(w/bg.width,h/bg.height);c.drawImage(bg,(w-bg.width*k)/2,(h-bg.height*k)/2,bg.width*k,bg.height*k)}
    if(segmenter&&t-this.lastMask>95){
      this.lastMask=t;sample.width=192;sample.height=Math.max(1,Math.round(192*h/w));sample.getContext('2d').drawImage(video,0,0,sample.width,sample.height);
      segmenter.segment(sample,result=>{
        const m=result.confidenceMasks?.at(-1);if(!m)return;
        mask.width=m.width;mask.height=m.height;const mc=mask.getContext('2d'),im=mc.createImageData(m.width,m.height),v=m.getAsFloat32Array();
        for(let i=0;i<v.length;i++)im.data[i*4+3]=255*limit((v[i]-.12)/.74);
        mc.putImageData(im,0,0);this.hasMask=true;
      });
    }
    if(this.hasMask){c.save();c.translate(w,0);c.scale(-1,1);c.globalCompositeOperation='destination-out';c.drawImage(mask,0,0,w,h);c.restore()}
    else {c.globalCompositeOperation='destination-out';c.fillStyle='rgba(0,0,0,.55)';c.fillRect(0,0,w,h)}
    c.restore();
    const left={x:w*.22,y:h*.48},right={x:w*.78,y:h*.48},size=Math.min(w,h)*.095;
    const tip=this.tip?{x:this.tip.x*w,y:this.tip.y*h}:o;
    const p=this.phase==='merge'?limit((t-this.start)/900):0,e=p*p*(3-2*p);
    // Spill light across the camera while keeping both sources distinct.
    const wash=(point,color,power,radius)=>{
      if(power<=0)return;
      const g=c.createRadialGradient(point.x,point.y,0,point.x,point.y,radius);
      for(const [k,a] of [[0,.76],[.38,.53],[.78,.19],[1,0]])g.addColorStop(k,'rgba('+color+','+power*a+')');
      c.fillStyle=g;c.fillRect(0,0,w,h);
    };
    c.save();c.globalCompositeOperation='screen';
    if(this.phase==='fire'){
      const f=limit((t-this.start)/470);
      wash(blend(this.launch,{x:w/2,y:h/2},f),colors.purple,1,w*(.75+f));
    }else{
      for(const [key,pos] of [['red',right],['blue',left]])if(this[key]){
        wash(blend(pos,tip,e),colors[key],limit((t-this[key])/360)*(1-e),Math.hypot(w*.52,h*.43));
      }
      wash(tip,colors.purple,e,w*.8);
    }
    c.restore();
    if(this.phase!=='fire'){
      for(const [key,pos] of [['red',right],['blue',left]])if(this[key]&&p<1)orb(c,blend(pos,tip,e),size*limit((t-this[key])/240)*(1-e*.8)+.01,colors[key],t);
      if(p>.55)orb(c,tip,size*(p-.55)/.45,colors.purple,t);
      if(p===1&&this.fireQueued){this.phase='fire';this.start=t;this.launch=tip}
    }else{
      const f=limit((t-this.start)/470);orb(c,blend(this.launch,{x:w/2,y:h/2},f),size+Math.hypot(w,h)*f**3,colors.purple,t*2);
      if(f===1){this.phase='broken';this.start=t;this.breakage=damage();this.breakage.draw(0);this.play('blast')}
    }
  }
}
