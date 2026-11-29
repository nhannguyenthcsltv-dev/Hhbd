// Positions use mirrored camera coordinates, with 600 units on the short axis.
export const TIPS = [4, 8, 12, 16, 20];
export const dist = (a, b) => Math.hypot(a.x-b.x, a.y-b.y);
export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
export const mix = (a, b, t) => a + (b-a)*t;
const average = arr => arr.reduce((a,b)=>a+b,0)/arr.length;

export function describe(points, label) {
  const palm = [0,5,9,13,17].map(i=>points[i]);
  const center = {x:average(palm.map(p=>p.x)), y:average(palm.map(p=>p.y))};
  const scale = Math.max(8, dist(points[0],points[9]),dist(points[5],points[17]));
  const fingers = [8,12,16,20].map(t => {
    const [base,mid,tip] = [points[t-3],points[t-2],points[t]];
    const a={x:mid.x-base.x,y:mid.y-base.y}, b={x:tip.x-mid.x,y:tip.y-mid.y};
    return (a.x*b.x+a.y*b.y)>0.16*dist(base,mid)*dist(mid,tip) &&
      dist(tip,points[0])>dist(mid,points[0])+scale*.12;
  });
  const spread = dist(points[4],points[5]) > scale*.53;
  const upright = points[12].y < points[9].y-scale*.3;
  return {points,label,center,scale,fingers,open:fingers.every(Boolean)&&upright,
    fist:fingers.every(v=>!v) && [8,12,16,20].every(t=>dist(points[t],center)<scale*1.12),
    frame:spread&&fingers[0]&&!fingers[2]&&!fingers[3]};
}

// Match by wrist motion first. Handedness helps with brief occlusion and crossing.
export function identify(hands, slots, now) {
  const cost = (h,i) => {
    const prev=slots[i];
    if (!prev || now-prev.at>1000) return 140 + (h.label === (i?'Right':'Left')?0:35);
    const lead=clamp(now-prev.at,0,90);
    const predicted={x:prev.center.x+prev.vx*lead,y:prev.center.y+prev.vy*lead};
    return dist(predicted,h.center)+(prev.label&&h.label&&prev.label!==h.label?80:0);
  };
  const ids = hands.length===2 ?
    (cost(hands[0],0)+cost(hands[1],1)<=cost(hands[0],1)+cost(hands[1],0)?[0,1]:[1,0]):
    hands.map(h=>cost(h,0)<=cost(h,1)?0:1);
  hands.forEach((h,i)=>{
    h.id=ids[i];
    const prev=slots[h.id],dt=prev?now-prev.at:Infinity;
    const follow=dt>0&&dt<260;
    const vx=follow?mix(prev.vx,clamp((h.center.x-prev.center.x)/dt,-1.5,1.5),.62):0;
    const vy=follow?mix(prev.vy,clamp((h.center.y-prev.center.y)/dt,-1.5,1.5),.62):0;
    slots[h.id]={center:h.center,label:h.label||prev?.label,at:now,vx,vy};
  });
  return hands;
}

export function cinemaPose(hands, width, height, face) {
  if(hands.length!==2||!hands.every(h=>h.open)) return false;
  const [l,r]=[...hands].sort((a,b)=>a.center.x-b.center.x);
  const head = face || {x:width*.5,y:height*.36,w:width*.2,h:height*.32};
  return l.center.x<head.x-head.w*.35 && r.center.x>head.x+head.w*.35 &&
    hands.every(h=>Math.abs(h.center.y-head.y)<head.h*(face ? .85 : .64)) &&
    Math.abs(l.center.y-r.center.y)<head.h*1.05;
}

export function stackedFists(hands,w,h,face) {
  if(hands.length!==2||!hands.every(hand=>hand.fist)) return null;
  const [top,bottom]=[...hands].sort((a,b)=>a.center.y-b.center.y);
  const scale=(top.scale+bottom.scale)/2;
  const x=(top.center.x+bottom.center.x)/2, y=(top.center.y+bottom.center.y)/2;
  const chest=face ? (y>face.y+face.h*.40 && Math.abs(x-face.x)<face.w*1.35) :
    (y>h*.39 && Math.abs(x-w/2)<w*.27);
  const gap=bottom.center.y-top.center.y;
  return chest && gap>scale*.28 && gap<scale*1.72 &&
    Math.abs(top.center.x-bottom.center.x)<scale*.86 ? {top:top.id,bottom:bottom.id} : null;
}

export function record(path, p, now, scale) {
  if(path.length && (now-path.at(-1).t>440 || dist(path.at(-1),p)>scale*.39)) path.length=0;
  if(!path.length || dist(path.at(-1),p)>scale*.008) path.push({x:p.x,y:p.y,t:now});
  while(path.length && (now-path[0].t>5800||path.length>170)) path.shift();
}

// A loop must cover the full circumference in order. A line retraced to its
// starting point and a zigzag inside a bounding box both fail these checks.
export function circle(path, scale, trimStart=true) {
  if(path.length<14) return null;
  for(let start=0;start<=(trimStart?path.length-14:0);start+=2) {
    const pts=path.slice(start);
    if(pts.at(-1).t-pts[0].t<380) continue;
    const xs=pts.map(p=>p.x),ys=pts.map(p=>p.y);
    const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys);
    const rx=(r-l)/2,ry=(b-t)/2,radius=(rx+ry)/2;
    if(Math.min(rx,ry)<scale*.073||Math.max(rx,ry)>2*Math.min(rx,ry)||dist(pts[0],pts.at(-1))>radius*.55) continue;
    const x=(r+l)/2,y=(b+t)/2;
    let turn=0,travel=0,error=0,last=null;
    for(const p of pts) {
      const dx=(p.x-x)/rx, dy=(p.y-y)/ry, angle=Math.atan2(dy,dx);
      if(last!==null){const d=Math.atan2(Math.sin(angle-last),Math.cos(angle-last));turn+=d;travel+=Math.abs(d)}
      error+=Math.abs(Math.hypot(dx,dy)-1);last=angle;
    }
    if(Math.abs(turn)>5.55 && Math.abs(turn)>travel*.77 && error/pts.length<.24) return {x,y,r:radius};
  }
  return null;
}

// Two opposing C-shaped hands enclose a hole between the thumbs and indices.
export function heldCircle(hands){
  if(hands.length!==2 || hands.some(h=>h.fist))return null;
  const [l,r]=[...hands].sort((a,b)=>a.center.x-b.center.x);
  const scale=(l.scale+r.scale)/2;
  const tips=[l.points[4],r.points[4],l.points[8],r.points[8]];
  const [lt,rt,li,ri]=tips;
  const mid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
  const top=mid(li,ri),bottom=mid(lt,rt);
  const height=dist(top,bottom),width=dist(l.center,r.center);
  if(dist(lt,rt)>scale*.95||dist(li,ri)>scale*.95||height<scale*.64||width<scale*1.03||
     width>scale*3.5||height/width<.34||height/width>1.5)return null;
  if(Math.max(lt.x,li.x)<l.center.x+scale*.16 || Math.min(rt.x,ri.x)>r.center.x-scale*.16)return null;
  return {x:(l.center.x+r.center.x+top.x+bottom.x)/4,y:(top.y+bottom.y)/2,r:(width+height)/4};
}

export function voiceWords(text) {
  const normalized=text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d');
  const dark=['ying','yin','yinh','yeng','in','inh','am','den','duoi'];
  const light=['yang','young','giang','dang','duong','trang','tren'];
  return (normalized.match(/[a-z]+/g)||[]).flatMap(w=>dark.includes(w)?['ying']:light.includes(w)?['yang']:[]);
}
