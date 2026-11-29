import {TIPS,clamp,dist,describe,identify,cinemaPose,stackedFists,record,circle,voiceWords} from './gestures.js';
import {observations,prism,poster,Aura,bagua} from './effects.js';

const $=id=>document.getElementById(id);
const view=$('view'),video=$('video'),canvas=$('canvas'),ctx=canvas.getContext('2d');
const camera=$('camera'),mic=$('mic'),counter=$('counter');
const speak=window.SpeechRecognition||window.webkitSpeechRecognition;
const base='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304';
const modelBase='https://storage.googleapis.com/mediapipe-models';
const hints={
  prism:'Giữ hai tay cách nhau và cử động các ngón để kéo, nghiêng và xoay khối màu. Tạo hai chữ L đối diện để trở về khung trắng đen.',
  cinema:'Nhìn vào camera, giơ hai bàn tay xòe ở hai bên đầu, lòng bàn tay hướng về phía camera. Giữ một nhịp để hiện chữ.',
  ritual:'Bật lệnh giọng nói. Chồng hai nắm đấm chạm nhau trước ngực, giữ nguyên rồi nói “ying”, tiếp theo là “yang”. Tách tay và vẽ một vòng tròn lớn bằng nắm đấm đang sáng hoặc đầu ngón trỏ. Bạn cũng có thể bấm nút Ying và Yang rồi chồng tay trong 6 giây.'
};
let selected='prism',mode='idle',generation=0,stream,modelsPromise,faceDetector;
let w=900,h=600,previousVideo=-1,lastInfer=-Infinity,lastFace=-Infinity,face=null;
let hands=[],slots=[],stack=null,lastStack=-Infinity,openSince=null,lastOpen=-Infinity,cinema=false;
let charges=new Map(),pending=new Map(),paths=[[],[]],seal=null,aura=new Aura();
let voice=null,listening=false,restartTimer=0,voiceRun=0;
let previewTime=performance.now();
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const put=(el,value)=>{if(el.textContent!==value)el.textContent=value};
function sound(message){$('soundStatus').hidden=!message;put($('soundStatus'),message)}
function choose(value){
  selected=value;previewTime=performance.now();
  document.querySelectorAll('[data-guide]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.guide===value)));
  put($('hint'),hints[value]);$('fallback').hidden=mode!=='live'||value!=='ritual';
}
document.querySelectorAll('[data-guide]').forEach(b=>b.onclick=()=>choose(b.dataset.guide));
choose('prism');

function resize(){
  const stage=$('stage'), sw=stage.clientWidth,sh=stage.clientHeight;
  const ratio=mode==='live'&&video.videoWidth?video.videoWidth/video.videoHeight:sw/sh;
  const vw=Math.min(sw,sh*ratio),vh=vw/ratio;
  const scale=600/Math.min(vw,vh);w=vw*scale;h=vh*scale;
  Object.assign(view.style,{width:vw+'px',height:vh+'px',left:(sw-vw)/2+'px',top:(sh-vh)/2+'px'});
  const dpr=Math.min(devicePixelRatio||1,2);
  canvas.width=Math.max(1,Math.round(vw*dpr));canvas.height=Math.max(1,Math.round(vh*dpr));
}
new ResizeObserver(resize).observe($('stage'));
video.addEventListener('resize',resize);

function clearRitual(){
  charges.clear();pending.clear();paths=[[],[]];seal=null;aura=new Aura();
}
function charge(kind,id){
  charges.set(kind,id);paths[id]=[];seal=null;
  const hand=hands.find(h=>h.id===id);
  if(hand)aura.ignite(paintingPoint(hand),kind,clamp(hand.scale*.48,14,53),performance.now());
}
function requestPower(kind,button=false){
  if(mode!=='live')return;
  const now=performance.now();
  if(stack && now-lastStack<(button?500:1100)) {
    charge(kind,kind==='ying'?stack.bottom:stack.top);
    sound(kind==='ying'?'Ying · tay dưới đã phát khí đen.':'Yang · tay trên đã phát khí trắng.');
  } else if(button){pending.set(kind,now+6000);sound('Chồng hai nắm đấm trước ngực trong 6 giây để kích hoạt.')}
  else sound('Đã nghe “'+kind+'”. Chồng hai nắm đấm trước ngực rồi đọc lại.');
}
document.querySelectorAll('[data-word]').forEach(b=>b.onclick=()=>requestPower(b.dataset.word,true));
$('clear').onclick=()=>{clearRitual();sound('Đã xóa hiệu ứng âm dương.')};

function stopVoice(message=''){
  listening=false;voiceRun++;clearTimeout(restartTimer);
  const old=voice;voice=null;
  if(old){old.onend=null;old.onresult=null;old.onerror=null;try{old.abort()}catch{}}
  mic.textContent='Bật lệnh giọng nói';mic.setAttribute('aria-pressed','false');sound(message);
}
function startVoice(){
  if(!speak){choose('ritual');sound('Trình duyệt này chưa hỗ trợ nhận giọng nói. Dùng các nút Ying và Yang ở dưới.');return}
  const run=++voiceRun;listening=true;choose('ritual');
  const rec=new speak();voice=rec;rec.lang='en-US';rec.continuous=true;rec.interimResults=true;rec.maxAlternatives=3;
  let handled=new Map(),emptyEnds=0,started=0;
  const start=()=>{if(run!==voiceRun||!listening)return;handled.clear();try{rec.start()}catch{stopVoice('Chưa mở được mic. Hãy thử lại hoặc dùng nút Ying và Yang.')}};
  rec.onstart=()=>{started=performance.now();mic.textContent='Tắt mic';mic.setAttribute('aria-pressed','true');sound('Đang nghe “ying” và “yang”.')};
  rec.onresult=event=>{
    if(run!==voiceRun)return;
    for(let i=event.resultIndex;i<event.results.length;i++){
      const result=event.results[i];
      const words=Array.from(result).map(a=>voiceWords(a.transcript)).find(w=>w.length)||[];
      const seen=handled.get(i)||new Set();
      for(const word of words)if(!seen.has(word)){seen.add(word);requestPower(word)}
      handled.set(i,seen);
    }
  };
  rec.onerror=e=>{
    if(e.error==='no-speech')return;
    stopVoice(e.error==='not-allowed'?'Mic chưa được cấp quyền. Bạn có thể dùng nút Ying và Yang.':'Nhận giọng nói bị gián đoạn. Bật lại mic hoặc dùng nút Ying và Yang.');
  };
  rec.onend=()=>{
    if(run!==voiceRun||!listening)return;
    emptyEnds=performance.now()-started<800?emptyEnds+1:0;
    if(emptyEnds>2){stopVoice('Mic chưa sẵn sàng. Dùng nút Ying và Yang hoặc thử bật lại.');return}
    restartTimer=setTimeout(start,320);
  };
  mic.textContent='Hủy bật mic';sound('Chờ quyền dùng mic…');start();
}
mic.onclick=()=>listening?stopVoice('Mic đã tắt.'):startVoice();

function reset(message){
  generation++;mode='idle';stopVoice();clearRitual();
  if(stream){for(const t of stream.getTracks()){t.onended=null;t.stop()}stream=null}
  video.srcObject=null;video.hidden=true;video.classList.remove('poster');
  hands=[];slots=[];stack=null;face=null;cinema=false;lastStack=lastOpen=lastFace=-Infinity;openSince=null;
  camera.textContent='Bật camera';counter.hidden=true;mic.disabled=true;$('fallback').hidden=true;
  put($('badge'),'Minh họa');put($('status'),message);resize();
}
async function models(){
  const {FilesetResolver,HandLandmarker,FaceDetector}=await import(base+'/vision_bundle.mjs');
  const files=await FilesetResolver.forVisionTasks(base+'/wasm');
  const detector=await HandLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:modelBase+'/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'},runningMode:'VIDEO',numHands:2});
  // Face position anchors the poster and chest poses when a face is visible.
  FaceDetector.createFromOptions(files,{baseOptions:{modelAssetPath:modelBase+'/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite'},runningMode:'VIDEO'}).then(d=>{faceDetector=d}).catch(()=>{});
  return detector;
}
let detector;
async function start(){
  const run=++generation;mode='loading';camera.textContent='Hủy';put($('status'),'Hãy cho phép trang dùng camera.');let phase='camera';
  try{
    if(!navigator.mediaDevices?.getUserMedia)throw Error('unsupported');
    const media=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:'user',width:{ideal:960},height:{ideal:720}}});
    if(run!==generation){media.getTracks().forEach(t=>t.stop());return}
    stream=media;video.srcObject=media;media.getVideoTracks()[0].onended=()=>{if(run===generation)reset('Camera đã ngắt kết nối.')};
    await video.play();if(run!==generation)return;
    phase='model';put($('status'),'Đang tải bộ nhận diện tay…');
    modelsPromise??=models().catch(e=>{modelsPromise=null;throw e});
    detector=await modelsPromise;if(run!==generation)return;
    mode='live';previousVideo=-1;lastInfer=-Infinity;video.hidden=false;camera.textContent='Tắt camera';
    counter.hidden=false;mic.disabled=false;$('fallback').hidden=selected!=='ritual';
    put($('badge'),'Trực tiếp');resize();
  }catch(e){
    if(run!==generation)return;
    reset(phase==='model'?'Chưa tải được bộ nhận diện. Kiểm tra kết nối rồi thử lại.':e.name==='NotAllowedError'?'Camera chưa được cấp quyền. Cho phép camera trong cài đặt trang rồi thử lại.':e.name==='NotFoundError'?'Thiết bị chưa có camera khả dụng.':'Chưa mở được camera. Mở trang bằng Chrome hoặc Safari và kiểm tra quyền camera.');
  }
}
camera.onclick=()=>mode==='idle'?start():reset('Camera đã tắt.');
window.addEventListener('pagehide',()=>reset('Camera đã tắt.'));
function paintingPoint(hand){
  return hand.fingers[0]&&!hand.fingers[2]?hand.points[8]:hand.center;
}
function checkCircle(now){
  if(seal&&now-seal.at<5000)return;
  let found;
  for(const path of paths) {found=circle(path,600);if(found)break}
  // If the two charged hands each traced an arc, stitch matching endpoints.
  const [a,b]=paths;
  if(!found&&charges.size===2&&Math.min(a.length,b.length)>=8&&Math.abs(a.at(-1).t-b.at(-1).t)<450){
    for(const arc of [b,[...b].reverse()]){
      if(dist(a.at(-1),arc[0])>42||dist(a[0],arc.at(-1))>42)continue;
      const pts=[...a,...arc].map((p,i)=>({...p,t:i*45}));
      found=circle(pts,600);if(found)break;
    }
  }
  if(found){seal={...found,r:clamp(found.r,48,220),at:now};paths=[[],[]]}
}
function processHands(now){
  if(faceDetector&&now-lastFace>320){
    lastFace=now;
    try{
      const f=faceDetector.detectForVideo(video,now).detections[0]?.boundingBox;
      face=f?{x:(1-(f.originX+f.width/2)/video.videoWidth)*w,y:(f.originY+f.height/2)/video.videoHeight*h,w:f.width/video.videoWidth*w,h:f.height/video.videoHeight*h}:null;
    }catch{face=null;faceDetector.close();faceDetector=null}
  }
  const result=detector.detectForVideo(video,now);
  hands=identify(result.landmarks.map((points,i)=>describe(points.map(p=>({x:(1-p.x)*w,y:p.y*h,z:p.z*w})),result.handedness?.[i]?.[0]?.categoryName)),slots,now);
  const pose=cinemaPose(hands,w,h,face);
  if(pose){openSince??=now;lastOpen=now}else openSince=null;
  cinema=(pose&&now-openSince>280)||(cinema&&now-lastOpen<210);
  video.classList.toggle('poster',cinema);
  const pair=stackedFists(hands,w,h,face);
  if(pair){stack=pair;lastStack=now}
  for(const [kind,until] of pending){
    if(now>until){pending.delete(kind);sound('Hết thời gian chờ. Bấm lại rồi chồng hai nắm đấm.')}
    else if(pair){pending.delete(kind);requestPower(kind)}
  }
  if(!pair&&!cinema){
    for(const hand of hands){
      if([...charges.values()].includes(hand.id)||(hand.fingers[0]&&!hand.fingers[1]&&!hand.fingers[2]))record(paths[hand.id],paintingPoint(hand),now,600);
      else paths[hand.id].length=0;
    }
    checkCircle(now);
  }else paths=[[],[]];
  if(seal&&now-seal.at>5000)seal=null;
  if(!hands.length&&slots.length&&slots.every(s=>!s||now-s.at>2600)&&!seal&&charges.size)clearRitual();
  put(counter,(hands.length*5)+' / 10 đầu ngón');
  const message=cinema?'Absolute Cinema':seal?'Bát quái đã xuất hiện.':pair?'Hai nắm đấm đã chạm. Đọc “ying” hoặc “yang”.':charges.size?'Vẽ một vòng tròn để gọi bát quái.':hands.length===2?'Di chuyển các ngón để điều khiển khung hình.':hands.length===1?'Đã thấy một tay. Giơ thêm tay còn lại.':'Đưa hai tay vào khung hình.';
  put($('status'),message);
}
function classic(){
  const points=hands.flatMap(hand=>[hand.points[4],hand.points[8]]);
  const x=points.reduce((s,p)=>s+p.x,0)/4,y=points.reduce((s,p)=>s+p.y,0)/4;
  points.sort((a,b)=>Math.atan2(a.y-y,a.x-x)-Math.atan2(b.y-y,b.x-x));
  ctx.save();ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();
  ctx.strokeStyle='white';ctx.lineWidth=2;ctx.stroke();ctx.clip();
  ctx.translate(w,0);ctx.scale(-1,1);
  if('filter' in ctx){ctx.filter='grayscale(1)';ctx.drawImage(video,0,0,w,h)}
  else{ctx.drawImage(video,0,0,w,h);ctx.globalCompositeOperation='saturation';ctx.fillStyle='#888';ctx.fillRect(0,0,w,h)}
  ctx.restore();
}
function live(now){
  if(video.readyState<2)return;
  if(video.currentTime!==previousVideo&&now-lastInfer>=55){
    previousVideo=video.currentTime;lastInfer=now;processHands(now);
  }
  if(cinema){poster(ctx,w,h);return}
  if(hands.length===2&&!charges.size&&!seal&&!hands.every(h=>h.fist)){
    if(hands.every(h=>h.frame))classic();else prism(ctx,hands,now);
  }
  observations(ctx,hands);
  const sources=[];
  for(const [kind,id] of charges){
    const hand=hands.find(h=>h.id===id);
    if(hand)sources.push({kind,p:paintingPoint(hand),size:clamp(hand.scale*.48,14,53)});
  }
  aura.draw(ctx,sources,now);if(seal)bagua(ctx,seal,now);
}

function idle(now){
  const t=reduced.matches?0:(now-previewTime);
  ctx.fillStyle='#0b101c';ctx.fillRect(0,0,w,h);
  const bloom=ctx.createRadialGradient(w*.5,h*.48,12,w*.5,h*.48,w*.56);
  bloom.addColorStop(0,selected==='cinema'?'#434349':'#212c48');bloom.addColorStop(1,'#090d16');
  ctx.fillStyle=bloom;ctx.fillRect(0,0,w,h);
  ctx.fillStyle='#535b6b80';for(let x=12;x<w;x+=29)for(let y=12;y<h;y+=29)ctx.fillRect(x,y,1.35,1.35);
  if(selected==='cinema'){poster(ctx,w,h);return}
  if(selected==='ritual'){bagua(ctx,{x:w/2,y:h*.5,r:Math.min(w,h)*.3,at:now-1000-(t%3000)},now);return}
  const demo=[-1,1].map((side,i)=>{
    const center={x:w*(.5+side*.33),y:h*.53};
    const hand={center,scale:90,points:[]};
    TIPS.forEach((tip,k)=>{
      const y=h*(.32+.088*k)+Math.sin(t*.0007+k+i)*6;
      const x=center.x-side*Math.sin(k*Math.PI/4)*w*.07;
      hand.points[tip]={x,y};hand.points[tip-1]={x:x+side*14,y:y+9};
    });
    return hand;
  });
  prism(ctx,demo,t);observations(ctx,demo);
}
function draw(now){
  ctx.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);ctx.clearRect(0,0,w,h);
  try{if(mode==='live')live(now);else idle(now)}
  catch(e){console.error(e);reset('Hiệu ứng bị gián đoạn. Hãy bật lại camera.')}
  requestAnimationFrame(draw);
}
resize();requestAnimationFrame(draw);
