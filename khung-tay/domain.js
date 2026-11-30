const bg=new Image(); bg.src=new URL('./domain.jpg',import.meta.url);
const mask=document.createElement('canvas'), sample=document.createElement('canvas');
const limit=n=>Math.max(0,Math.min(1,n)), distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const blend=(a,b,p)=>({x:a.x+(b.x-a.x)*p,y:a.y+(b.y-a.y)*p});
const colors={red:'255,28,64',blue:'35,103,255',purple:'174,53,255'};
// Cache the small spiral geometry; each animation frame only rotates and paints it.
function makeCoil(turns,width){
  const ribbon=new Path2D(),rim=new Path2D(),inside=[];
  for(let i=0;i<=72;i++){
    const u=i/72,angle=u*turns*Math.PI*2,rad=.05+.95*u;
    const x=rad*Math.cos(angle),y=rad*Math.sin(angle);
    if(i===0){rim.moveTo(x,y);ribbon.moveTo(x,y)}
    else{rim.lineTo(x,y);ribbon.lineTo(x,y)}
    const inner=rad-width*(.12+.88*Math.sin(Math.PI*u));
    inside.push([inner*Math.cos(angle),inner*Math.sin(angle)]);
  }
  for(let i=inside.length-1;i>=0;i--)ribbon.lineTo(...inside[i]);
  ribbon.closePath();return {ribbon,rim};
}
const mainCoil=makeCoil(1.38,.045),smallCoil=makeCoil(1.85,.13);
function orb(c,p,r,color,t){
  c.save();c.translate(p.x,p.y);
  const g=c.createRadialGradient(-r*.12,-r*.12,0,0,0,r*1.7);
  [[0,'255,249,255',1],[.18,color,1],[.43,color,.6],[.62,color,.17],[1,color,0]].forEach(([k,rgb,a])=>g.addColorStop(k,'rgba('+rgb+','+a+')'));
  c.fillStyle=g;c.fillRect(-2*r,-2*r,4*r,4*r);
  c.rotate(t*.0024);c.scale(r,r);
  c.fillStyle='rgba('+color+',.83)';c.strokeStyle='rgba(255,240,255,.72)';c.lineWidth=.009;
  for(let arm=0;arm<12;arm++){
    c.rotate(Math.PI/6);c.fill(mainCoil.ribbon);c.stroke(mainCoil.rim);
  }
  for(let i=0;i<16;i++){
    const ring=i<6?.38:.71,angle=i<6?i*Math.PI/3:(i-6)*Math.PI/5+.17;
    c.save();c.translate(ring*Math.cos(angle),ring*Math.sin(angle));
    const size=.105+.025*Math.sin(i*3);c.scale(size,size);
    c.rotate(i*2.4+t*(i%2?.0037:-.0031));c.lineWidth=.064;
    c.fill(smallCoil.ribbon);c.stroke(smallCoil.rim);c.restore();
  }
  c.restore();
}
function damage(video){
  const layer=document.createElement('canvas');Object.assign(layer.style,{position:'fixed',inset:0,width:'100vw',height:'100vh',pointerEvents:'none',zIndex:2147483647});
  layer.setAttribute('aria-hidden','true');document.body.append(layer);
  const c=layer.getContext('2d');let seed=705;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const angles=Array.from({length:31},(_,i)=>(i+random()*.68)*2*Math.PI/31);
  // Shared vertices make adjoining pieces meet at the same fracture.
  const rings=[.17,.24,.37,.62,1,1.65].map((r,j)=>angles.map(a=>{
    const radius=r*(.85+.26*random()),b=a+(random()-.5)*.07;
    return [Math.cos(b)*radius,Math.sin(b)*radius*(j?1:.86)];
  }));
  const chips=Array.from({length:68},()=>{const a=random()*Math.PI*2;return {x:Math.cos(a),y:Math.sin(a),v:.12+.83*random(),size:2+7*random(),spin:random()*10-5}});
  const glass=document.createElement('canvas');
  function makeGlass(w,h){
    glass.width=w;glass.height=h;
    const g=glass.getContext('2d'),s=Math.min(w,h);
    const bounds=video.getBoundingClientRect();
    g.translate(w/2,h/2);
    const nodes=rings.map((ring,j)=>ring.map(([x,y])=>[x*s*(j===5?Math.max(w/h,h/w):1),y*s*(j===5?Math.max(w/h,h/w):1)]));
    const polygon=points=>{g.beginPath();for(const pt of points)g.lineTo(...pt);g.closePath()};
    function crack(a,b,width){
      g.beginPath();g.moveTo(...a);g.lineTo(...b);g.lineWidth=width+1;g.strokeStyle='#0b0e17c9';g.stroke();
      g.beginPath();g.moveTo(a[0]+.9,a[1]-.7);g.lineTo(b[0]+.9,b[1]-.7);g.lineWidth=width*.65;g.strokeStyle='#e8f1f7d6';g.stroke();
    }
    nodes.slice(0,-1).forEach((row,j)=>row.forEach((a,i)=>{
      const n=(i+1)%row.length,b=row[n],e=nodes[j+1][n],f=nodes[j+1][i];
      if(j<3&&(i+j)%3!==0){
        g.save();polygon([a,b,e,f]);g.clip();
        g.globalAlpha=.5;g.translate(bounds.right-w/2+Math.cos(i)*10,bounds.top-h/2+Math.sin(i)*7);
        g.scale(-1,1);g.drawImage(video,0,0,bounds.width,bounds.height);g.restore();
        polygon([a,b,e,f]);g.fillStyle=i%3?'#cadaef1a':'#0708193a';g.fill();
      }
      crack(a,f,j<2?2:1);
      if(j<2||(i+3*j)%5<2)crack(a,b,1.2);
      if(i%3===0)crack([(a[0]+f[0])/2,(a[1]+f[1])/2],[(e[0]+f[0])/2,(e[1]+f[1])/2],.75);
    }));
    polygon(nodes[0]);g.shadowColor='#100d19';g.shadowBlur=12;g.fillStyle='#040306';g.fill();g.shadowBlur=0;
    nodes[0].forEach((a,i)=>{const b=nodes[0][(i+1)%angles.length];polygon([a,b,[b[0]*.95,b[1]*.95],[a[0]*.88,a[1]*.88]]);g.fillStyle=i%3?'#4f5262':'#d1d7da';g.fill()});
  }
  return {layer,draw(elapsed){
    const w=innerWidth,h=innerHeight,s=Math.min(w,h),u=elapsed/1000;
    if(!glass.dataset.ready||layer.width!==w||layer.height!==h){layer.width=w;layer.height=h;makeGlass(w,h);glass.dataset.ready='1'}
    c.clearRect(0,0,w,h);c.save();c.globalAlpha=limit((5000-elapsed)/480);
    if(elapsed<220){c.beginPath();c.arc(w/2,h/2,Math.hypot(w,h)*(.06+elapsed/220),0,2*Math.PI);c.clip()}
    const shake=s*.016*Math.exp(-elapsed/75);
    c.drawImage(glass,shake*Math.sin(elapsed*.11),shake*Math.cos(elapsed*.08));
    if(u<1.4){
      c.globalAlpha=limit((1.4-u)*1.6);
      for(const chip of chips){
        const travel=s*(.16+chip.v*u);
        c.save();c.translate(w/2+chip.x*travel,h/2+chip.y*travel+s*.55*u*u);
        c.rotate(chip.spin*(u+.3));c.scale(chip.size,chip.size);
        c.beginPath();c.moveTo(-1,-.5);c.lineTo(.7,-.8);c.lineTo(.24,1.35);c.closePath();c.fillStyle='#98adc697';c.fill();c.strokeStyle='#edf4ffcc';c.lineWidth=.13;c.stroke();c.restore();
      }
    }
    c.restore();
  }};
}
export class Domain{
  constructor(play){this.play=play;this.reset()}
  reset(){this.breakage?.layer.remove();this.breakage=null;this.phase='ready';this.fireQueued=false;this.red=this.blue=false;this.signId=null;this.signAt=-Infinity;this.joinAnchor=null;this.singleSince=null;this.poses={};this.tip=null;this.lastMask=-Infinity;this.hasMask=false}
  observe(hands,face,w,h,t,domainHand,foreheadTouch){
    this.body=face?{x:face.x/w,y:limit((face.y+face.h*.7)/h)}:{x:.5,y:.55};
    if(domainHand){
      if(this.signId!==domainHand.id||t-this.signAt>360)this.signSince=t;
      this.signId=domainHand.id;this.signAt=t;
      if(t-this.signSince>=135)this.poses.domain=t;
    }else if(foreheadTouch){
      this.signId=null;delete this.poses.domain;
    }
    for(const hand of hands){
      const {points:p,scale:s,fingers:f}=hand;
      if(!hand.open&&(distance(p[4],p[12])<s*.78||distance(p[4],p[8])<s*.62||hand.frame)){
        this.poses.hollow=t;const tip=f[0]?p[8]:p[12];const dest={x:tip.x/w,y:tip.y/h};this.tip=this.tip?blend(this.tip,dest,.65):dest;
      }
    }
    if(this.phase!=='open'||(this.red&&this.blue))return;
    if(hands.length===2){
      const [a,b]=hands;
      if(distance(a.center,b.center)<2.3*Math.max(a.scale,b.scale)){
        this.joinAnchor=blend(a.center,b.center,.5);this.poses.join=t;
      }else this.joinAnchor=null;
      this.singleSince=null;return;
    }
    const hand=hands[0];
    if(!hand){this.singleSince=null;return}
    const {center,scale,points}=hand;
    // Overlapping palms can become one detection. Retain a recent join at
    // the same spot, or accept a compact hand held in front of the chest.
    const following=this.joinAnchor&&t-(this.poses.join??-Infinity)<650&&distance(center,this.joinAnchor)<scale*1.35;
    const chest=face?Math.abs(center.x-face.x)<Math.max(face.w*1.12,scale)&&center.y>face.y+face.h*.3&&center.y<face.y+face.h*2.9:
      Math.abs(center.x-w*.5)<w*.25&&center.y>h*.42&&center.y<h*.94;
    const compact=distance(points[8],points[20])<scale*1.65||hand.fingers.filter(Boolean).length<=2;
    if(following||(chest&&compact)){
      if(this.singleSince===null||t-this.singleAt>300||distance(center,this.singleCenter)>scale*.75)this.singleSince=t;
      this.singleAt=t;this.singleCenter=center;
      if(following||t-this.singleSince>=260){
        if(!following)this.joinAnchor=center;
        this.poses.join=t;
      }
    }else{this.singleSince=null;this.joinAnchor=null}
  }
  command(word,t){
    const recent=k=>t-(this.poses[k]??-Infinity)<3200;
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
      for(const [k,a] of [[0,.62],[.38,.43],[.78,.15],[1,0]])g.addColorStop(k,'rgba('+color+','+power*a+')');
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
      const f=limit((t-this.start)/470);orb(c,blend(this.launch,{x:w/2,y:h/2},f),size+Math.hypot(w,h)*f**3,colors.purple,t);
      if(f===1){this.phase='broken';this.start=t;this.breakage=damage(video);this.breakage.draw(0);this.play('blast')}
    }
  }
}
