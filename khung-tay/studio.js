import {Domain} from './domain.js?v=2';
import {InkTracker} from './ink-tracker.js?v=flow1';
import {InkMotion} from './ink-motion.js?v=flow1';
import {Jump,holdMs,foreheadTouch,speedLines} from './teleport.js';
import {GestureSounds} from './sounds.js?v=domain1';
import {PulseMic} from './microphone.js';
import {TIPS,clamp,dist,describe,identify,cinemaPose,stackedFists,record,circle,heldCircle,voiceWords} from './gestures.js?v=flow1';
import {observations,prism,poster,Ink,inkSource,taiji,sealDuration} from './effects.js?v=flow1';

const $=id=>document.getElementById(id);
const view=$('view'),video=$('video'),canvas=$('canvas'),ctx=canvas.getContext('2d');
const camera=$('camera'),mic=$('mic'),counter=$('counter');
const speak=window.SpeechRecognition||window.webkitSpeechRecognition;
const base='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304';
const modelBase='https://storage.googleapis.com/mediapipe-models';
const jump=new Jump(),clips=new GestureSounds();
const domain=new Domain(key=>clips.play(key));
document.querySelectorAll('[data-spell]').forEach(b=>b.onclick=()=>domain.command(b.dataset.spell,performance.now()));
let segmenter=null,lastSeenFace=-Infinity;
const hints={
  domain:'Bật camera và mic. Giơ hai ngón chéo rồi nói “Domain Expansion”. Đan tay, nói “Red” và “Blue”. Chụm ngón như chuẩn bị búng, nói “Hollow”, rồi “Purple”. Các nút bên dưới thay cho lời nói.', 
  teleport:'Chụm ngón trỏ và ngón giữa của một tay, chạm nhẹ lên trán. Khi khung hình đứng lại, bạn có 2 giây để đổi chỗ. Hạ tay trước lần dịch chuyển tiếp theo.',
  prism:'Xòe hai tay và xoay cổ tay. Năm cạnh nối từng cặp ngón cùng tên, từ ngón cái đến ngón út. Một mặt kính đảo sáng tối của hình camera.',
  cinema:'Xòe hai tay hai bên đầu, lòng bàn tay hướng về camera. Giữ khoảng 1 giây để cả khung hình chuyển sang Absolute Cinema.',
  ritual:'Bật mic, chồng hai nắm đấm trước ngực rồi nói hai tiếng ngắn, ngắt nhẹ ở giữa. Tiếng đầu gọi mực đen ở tay dưới, tiếng sau gọi mực trắng ở tay trên. Tách hai tay vẽ hai nửa vòng, hoặc khum hai bàn tay thành chữ O để mực nhập thành vòng thái cực.'
};
let selected='prism',mode='idle',generation=0,stream,modelsPromise,faceDetector;
let w=900,h=600,previousVideo=-1,lastInfer=-Infinity,lastFace=-Infinity,face=null;
let hands=[],slots=[],stack=null,lastStack=-Infinity,openSince=null,lastOpen=-Infinity,cinema=false;
let charges=new Map(),pending=new Map(),paths=[[],[]],seal=null,ink=new Ink(),circleSince=null;
const tracker=new InkTracker();
let motion=new InkMotion(),brushes=[],lastCircleScan=-Infinity,lastEnds=[],lastApplied=-Infinity;
function prepareInkTracking(){
  tracker.prepare(base,modelBase+'/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task');
}
let pulseMic=null,voice=null,listening=false,restartTimer=0,voiceRun=0;
let previewTime=performance.now();
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const put=(el,value)=>{if(el.textContent!==value)el.textContent=value};
function sound(message){$('soundStatus').hidden=!message;put($('soundStatus'),message)}
function choose(value,automatic=false){
  if(mode==='live'&&value==='ritual')prepareInkTracking();
  if(value!==selected&&(selected==='domain'||value==='domain')){
    if(!automatic){stopVoice();domain.reset()}
    clearRitual();jump.reset();cinema=false;openSince=null;lastOpen=-Infinity;video.classList.remove('poster');clips.stop();
  }
  $('domainCommands').hidden=mode!=='live'||value!=='domain';
  selected=value;previewTime=performance.now();
  document.querySelectorAll('[data-guide]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.guide===value)));
  $('voiceOptions').hidden=value!=='ritual'&&value!=='domain';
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
  charges.clear();pending.clear();paths=[[],[]];seal=null;ink=new Ink();motion=new InkMotion();brushes=[];circleSince=null;lastCircleScan=-Infinity;lastEnds=[];
}
function charge(kind,id){
  if(charges.get(kind)===id)return;
  prepareInkTracking();
  charges.set(kind,id);paths[id]=[];seal=null;
}
function requestPower(kind){
  if(mode!=='live'||seal)return;
  const now=performance.now();
  if(stack && now-lastStack<2400) {
    charge(kind,kind==='ying'?stack.bottom:stack.top);
    sound(kind==='ying'?'Mực đen đã phủ tay dưới.':'Mực trắng đã phủ tay trên.');
  } else {
    pending.set(kind,now+6000);
    sound('Đã nhận lệnh. Chồng hai nắm đấm trước ngực trong 6 giây.');
  }
}
document.querySelectorAll('[data-word]').forEach(b=>b.onclick=()=>requestPower(b.dataset.word));
$('clear').onclick=()=>{clearRitual();sound('Đã xóa hiệu ứng âm dương.')};

function stopVoice(message=''){
  listening=false;voiceRun++;clearTimeout(restartTimer);
  pulseMic?.close();pulseMic=null;
  const old=voice;voice=null;
  if(old){old.onend=null;old.onresult=null;old.onerror=null;try{old.abort()}catch{}}
  mic.textContent='Bật lệnh giọng nói';mic.setAttribute('aria-pressed','false');sound(message);
}
function spellWords(text){
  const words=text.toLowerCase().match(/\b(?:domain(?: expansion)?|đô men|đô mên|đô main|the main|expansion|red|read|bread|blue|blew|blu|hollow|hello|holo|purple|purpl|people)\b/g)||[];
  return words.map(w=>/domain|main|men|mên|expansion/.test(w)?'domain':/^(red|read|bread)$/.test(w)?'red':/^bl/.test(w)?'blue':/^(hello|holo|hollow)$/.test(w)?'hollow':'purple');
}
function cast(word,t){
  if(domain.phase==='ready'&&word==='domain'&&t-(domain.poses.domain??-Infinity)<2500){
    if(selected!=='domain'){choose('domain',true);if(voice){stopVoice();startVoice()}}
  }
  if(selected==='domain')domain.command(word,t);
}
function nextSpell(t){
  const fresh=k=>t-(domain.poses[k]??-Infinity)<650;
  if(domain.phase==='ready')return fresh('domain')?'domain':null;
  if(selected!=='domain')return null;
  if(domain.phase==='open'){
    if(!domain.red||!domain.blue)return fresh('join')?(domain.red?'blue':'red'):null;
    return fresh('hollow')?'hollow':null;
  }
  return domain.phase==='merge'&&!domain.fireQueued&&t-domain.start>550?'purple':null;
}
function poseGuide(now){
  const box=$('poseGuide');
  const key=domain.phase==='ready'?'domain':domain.phase==='open'?(!domain.red||!domain.blue?'join':'hollow'):null;
  const ok=key&&now-(domain.poses[key]??-Infinity)<450;
  const names={domain:'hai ngón giơ sát nhau',join:'hai tay đan gần nhau',hollow:'tay chuẩn bị búng'};
  box.hidden=mode!=='live'||(!key&&domain.phase!=='merge');
  if(!box.hidden)put(box,key?(ok?'✓ Đã nhận '+names[key]+'. ':'Đang chờ '+names[key]+'. ')+(ok?(listening?'Nói ':'Bật mic rồi nói ')+(key==='domain'?'“Domain Expansion”.':key==='join'?(domain.red?'“Blue”.':'“Red”.'):'“Hollow”.'):''):'✓ Đã dung hợp. Nói “Purple” để phóng cầu.');
}
function awaitingPulse(now){return mode==='live'&&(!!nextSpell(now)||(selected!=='domain'&&!seal&&charges.size<2&&now-lastStack<1600))}
function nextPulse(){const t=performance.now(),spell=nextSpell(t);if(spell){cast(spell,t);return}if(selected==='domain')return;requestPower(charges.has('ying')?'yang':'ying')}
async function startVoice(){
  const run=++voiceRun;listening=true;if(selected!=='domain')choose('ritual');
  mic.textContent='Hủy bật mic';sound('Chờ quyền dùng mic…');
  if($('voiceMode').value==='pulse'){
    const local=new PulseMic();pulseMic=local;
    try{
      await local.start((level,at)=>{
        if(run===voiceRun&&local.gate.update(level,at,awaitingPulse(performance.now())))nextPulse();
      });if(run!==voiceRun)return;
      mic.textContent='Tắt mic';mic.setAttribute('aria-pressed','true');
      sound('Mic sẵn sàng. Giơ hai ngón và nói “Domain Expansion”, hoặc chồng hai nắm tay để gọi mực.');
    }catch{if(run===voiceRun)stopVoice('Chưa mở được mic. Kiểm tra quyền mic hoặc dùng hai nút bên dưới.')}
    return;
  }
  if(!speak){stopVoice('Trình duyệt chưa hỗ trợ đọc từ. Dùng nút lệnh bên dưới.');return}
  const rec=new speak();voice=rec;rec.lang=selected==='domain'?'en-US':'vi-VN';rec.continuous=true;rec.interimResults=true;rec.maxAlternatives=5;
  let handled=new Map(),emptyEnds=0,started=0;
  const start=()=>{if(run!==voiceRun||!listening)return;handled.clear();try{rec.start()}catch{stopVoice('Chưa mở được mic. Hãy thử lại hoặc dùng nút lệnh bên dưới.')}};
  rec.onstart=()=>{started=performance.now();mic.textContent='Tắt mic';mic.setAttribute('aria-pressed','true');sound('Mic đang nghe. Giơ hai ngón để gọi Domain hoặc chồng nắm tay để gọi mực.')};
  rec.onresult=event=>{
    if(run!==voiceRun)return;
    for(let i=event.resultIndex;i<event.results.length;i++){
      const result=event.results[i];
      const words=Array.from(result).map(a=>spellWords(a.transcript)).find(w=>w.length)
        ||Array.from(result).map(a=>voiceWords(a.transcript)).find(w=>w.length)||[];
      const seen=handled.get(i)||new Set();
      for(const word of words)if(!seen.has(word)){seen.add(word);if(word==='ying'||word==='yang'){if(selected!=='domain')requestPower(word)}else cast(word,performance.now())}
      handled.set(i,seen);
    }
  };
  rec.onerror=e=>{
    if(e.error==='no-speech')return;
    stopVoice(e.error==='not-allowed'?'Mic chưa được cấp quyền. Bạn có thể dùng nút lệnh bên dưới.':'Nhận giọng nói bị gián đoạn. Bật lại mic hoặc dùng nút lệnh bên dưới.');
  };
  rec.onend=()=>{
    if(run!==voiceRun||!listening)return;
    emptyEnds=performance.now()-started<800?emptyEnds+1:0;
    if(emptyEnds>2){stopVoice('Mic chưa sẵn sàng. Dùng nút lệnh bên dưới hoặc thử bật lại.');return}
    restartTimer=setTimeout(start,320);
  };
  mic.textContent='Hủy bật mic';sound('Chờ quyền dùng mic…');start();
}
$('voiceMode').onchange=()=>{if(listening){stopVoice();startVoice()}};
mic.onclick=()=>listening?stopVoice('Mic đã tắt.'):startVoice();

function reset(message){
  domain.reset();$('poseGuide').hidden=true;$('domainCommands').hidden=true;
  generation++;mode='idle';stopVoice();clearRitual();jump.reset();clips.stop();tracker.close();tracker.disabled=false;lastApplied=-Infinity;lastSeenFace=-Infinity;
  if(stream){for(const t of stream.getTracks()){t.onended=null;t.stop()}stream=null}
  video.srcObject=null;video.hidden=true;video.classList.remove('poster');
  hands=[];slots=[];stack=null;face=null;cinema=false;lastStack=lastOpen=lastFace=-Infinity;openSince=null;
  camera.textContent='Bật camera';counter.hidden=true;mic.disabled=true;$('fallback').hidden=true;
  put($('badge'),'Minh họa');put($('status'),message);resize();
}
async function models(){
  const {FilesetResolver,HandLandmarker,FaceDetector,ImageSegmenter}=await import(base+'/vision_bundle.mjs');
  const files=await FilesetResolver.forVisionTasks(base+'/wasm');
  const detector=await HandLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:modelBase+'/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'},runningMode:'VIDEO',numHands:2});
  // Face position anchors the poster and chest poses when a face is visible.
  FaceDetector.createFromOptions(files,{baseOptions:{modelAssetPath:modelBase+'/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite'},runningMode:'VIDEO'}).then(d=>{faceDetector=d}).catch(()=>{});
  if(ImageSegmenter)ImageSegmenter.createFromOptions(files,{baseOptions:{modelAssetPath:modelBase+'/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite'},runningMode:'IMAGE',outputCategoryMask:false,outputConfidenceMasks:true}).then(s=>{segmenter=s}).catch(()=>{});
  return detector;
}
let detector;
async function start(){
  clips.unlock();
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
    $('domainCommands').hidden=selected!=='domain';counter.hidden=false;mic.disabled=false;$('fallback').hidden=selected!=='ritual';
    if(selected==='ritual')prepareInkTracking();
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
function inkSources(){
  return Array.from(charges).flatMap(([kind,id])=>{
    const hand=hands.find(h=>h.id===id);return hand?[inkSource(hand,kind)]:[];
  });
}
function finishCircle(found,now){
  const origins=brushes.length?brushes:inkSources();
  seal={...found,r:clamp(found.r,36,260),at:now,origins};
  paths=[[],[]];circleSince=null;
}
function checkCircle(now){
  if(seal)return;
  const held=charges.size===2?heldCircle(hands):null;
  if(held){
    circleSince??=now;
    if(now-circleSince>=320){finishCircle(held,now);return}
  }else circleSince=null;
  if(now-lastCircleScan<90)return;
  const [a,b]=paths;
  const endA=a.at(-1),endB=b.at(-1);
  if(endA===lastEnds[0]&&endB===lastEnds[1])return;
  lastEnds=[endA,endB];lastCircleScan=now;
  let found;
  if(charges.size===2&&Math.min(a.length,b.length)>=6&&Math.abs(a.at(-1).t-b.at(-1).t)<550){
    // Opposite arcs can start together or at opposite sides of the circle.
    // Trim the initial approach to the top/bottom before joining the two arcs.
    for(let i=0;i<=Math.min(30,a.length-6)&&!found;i+=2){
      for(let j=0;j<=Math.min(30,b.length-6)&&!found;j+=2){
        if(Math.abs(a[i].t-b[j].t)>650)continue;
        for(const reverse of [true,false]){
          const first=reverse?b.at(-1):b[j],last=reverse?b[j]:b.at(-1);
          if(dist(a.at(-1),first)>62||dist(a[i],last)>62)continue;
          const right=b.slice(j);if(reverse)right.reverse();
          const pts=[...a.slice(i),...right].map((p,k)=>({...p,t:k*55}));
          found=circle(pts,600,false);if(found)break;
        }
      }
    }
  }
  if(!found)for(const path of paths){found=circle(path,600);if(found)break}
  if(found)finishCircle(found,now);
}
function processHands(now,result,at){
  lastApplied=at;
  hands=identify(result.landmarks.map((points,i)=>describe(points.map(p=>({x:(1-p.x)*w,y:p.y*h,z:p.z*w})),result.handedness?.[i]?.[0]?.categoryName)),slots,at);
  const needsFace=!charges.size||hands.some(h=>h.open||h.fingers[0]&&h.fingers[1]&&(!h.fingers[2]||!h.fingers[3]));
  if(faceDetector&&needsFace&&now-lastFace>320){
    lastFace=now;
    try{
      const f=faceDetector.detectForVideo(video,now).detections[0]?.boundingBox;
      if(f){lastSeenFace=now;face={x:(1-(f.originX+f.width/2)/video.videoWidth)*w,y:(f.originY+f.height/2)/video.videoHeight*h,w:f.width/video.videoWidth*w,h:f.height/video.videoHeight*h}}else if(now-lastSeenFace>800)face=null;
    }catch{face=null;faceDetector.close();faceDetector=null}
  }
  domain.observe(hands,face,w,h,now);poseGuide(now);
  if(selected==='domain'){
    put(counter,(hands.length*5)+' / 10 đầu ngón');
    put($('status'),domain.phase==='ready'?'Giơ hai ngón chéo và nói “Domain Expansion”.':domain.phase==='open'?(!domain.red||!domain.blue?'Đan hai tay và gọi '+[!domain.red&&'Red',!domain.blue&&'Blue'].filter(Boolean).join(' và ')+'.':'Chụm tay để búng rồi nói “Hollow”.'):domain.phase==='merge'?'Nói “Purple” để phóng cầu.':'Hollow Purple');return;
  }
  const touchHand=face&&hands.find(hand=>foreheadTouch([hand],face));
  if(jump.trigger(Boolean(touchHand),now)){
    jump.capture(video,segmenter,face,touchHand.center,w,h);
    cinema=false;openSince=null;lastOpen=-Infinity;video.classList.remove('poster');
    put($('badge'),'Dịch chuyển');put($('status'),'Khung hình đang dừng. Đổi chỗ ngay!');
    return;
  }
  try{if(!charges.size&&!seal)jump.sample(video,segmenter,now,!face&&!hands.length)}catch{segmenter?.close();segmenter=null}
  const pose=cinemaPose(hands,w,h,face);
  if(pose){if(now-lastOpen>650)openSince=null;openSince??=now;lastOpen=now}
  else if(now-lastOpen>150)openSince=null;
  const wasCinema=cinema;
  cinema=(pose&&openSince!==null&&now-openSince>=1000)||(cinema&&now-lastOpen<210);
  if(cinema&&!wasCinema)clips.play('cinema');
  video.classList.toggle('poster',cinema);
  const pair=stackedFists(hands,w,h,face);
  if(pair){stack=pair;lastStack=now}
  for(const [kind,until] of pending){
    if(now>until){pending.delete(kind);sound('Hết thời gian chờ. Bấm lại rồi chồng hai nắm đấm.')}
    else if(pair){pending.delete(kind);requestPower(kind)}
  }
  if(charges.size&&!seal)motion.observe(inkSources(),at);
  if(!cinema&&!seal&&(!pair||charges.size===2)){
    for(const hand of hands){
      if([...charges.values()].includes(hand.id)||(hand.fingers[0]&&!hand.fingers[1]&&!hand.fingers[2]))record(paths[hand.id],paintingPoint(hand),now,600);
      else paths[hand.id].length=0;
    }
    checkCircle(now);
  }else paths=[[],[]];
  if(seal&&now-seal.at>=sealDuration){clearRitual();sound(listening?'Mic sẵn sàng cho lượt tiếp theo.':'')}
  if(!hands.length&&slots.length&&slots.every(s=>!s||now-s.at>2600)&&!seal&&charges.size)clearRitual();
  put(counter,(hands.length*5)+' / 10 đầu ngón');
  let message='Đưa hai tay vào khung hình.';
  if(cinema)message='Absolute Cinema';
  else if(seal)message='Hai vệt mực nhập thành vòng thái cực.';
  else if(pair){
    if(charges.size===2)message='Tách hai tay và vẽ vòng tròn.';
    else if(charges.size===1)message='Đã nhận một màu. Nói tiếng tiếp theo.';
    else message=listening?'Đã thấy hai nắm đấm. Nói tiếng đầu tiên.':'Đã thấy hai nắm đấm. Bật mic rồi nói hai tiếng ngắn.';
  }else if(charges.size)message='Vẽ vòng tròn hoặc khum hai tay thành chữ O.';
  else if(hands.length===2)message='Di chuyển các ngón để điều khiển khung hình.';
  else if(hands.length===1)message='Đã thấy một tay. Giơ thêm tay còn lại.';
  put($('status'),message);
}
function live(now){
  if(jump.shot){
    if(now-jump.shot.at<holdMs){jump.draw(ctx,w,h,now);return}
    jump.shot=null;jump.lastTouch=now;clips.play('teleport');put($('badge'),'Trực tiếp');put($('status'),'Dịch chuyển hoàn tất.');
    lastFace=-Infinity;face=null;hands=[];slots=[];paths=[[],[]];
    return;
  }
  if(video.readyState<2)return;
  const packet=tracker.take();
  if(charges.size&&packet&&now-packet.at>=430)tracker.fail();
  const threaded=charges.size>0&&tracker.ready;
  if(threaded&&packet&&packet.at>lastApplied&&now-packet.at<430){
    processHands(now,packet.result,packet.at);
  }
  if(!jump.shot&&(!threaded||!tracker.busy)&&video.currentTime!==previousVideo&&now-lastInfer>=(threaded?30:55)){
    previousVideo=video.currentTime;lastInfer=now;
    if(threaded)tracker.send(video,now);
    else processHands(now,detector.detectForVideo(video,now),now);
  }
  if(jump.shot){jump.draw(ctx,w,h,now);return}
  if(pulseMic?.pulse(now,awaitingPulse(now)))nextPulse();
  if(selected==='domain'){domain.draw(ctx,w,h,now,video,segmenter);return}
  if(cinema){poster(ctx,w,h);return}
  if(hands.length===2&&!charges.size&&!seal&&!hands.every(h=>h.fist)){
    prism(ctx,hands,now,video,w,h);
  }
  const fade=seal?clamp(1-(now-seal.at)/620,0,1):1;
  if(!charges.size&&!seal)observations(ctx,hands);
  brushes=seal?[]:motion.sample(now);
  ink.draw(ctx,brushes,now,fade,w,h);
  if(seal)taiji(ctx,seal,now);
}

function idle(now){
  const t=reduced.matches?0:(now-previewTime);
  ctx.fillStyle='#0b101c';ctx.fillRect(0,0,w,h);
  const bloom=ctx.createRadialGradient(w*.5,h*.48,12,w*.5,h*.48,w*.56);
  bloom.addColorStop(0,selected==='cinema'?'#434349':'#212c48');bloom.addColorStop(1,'#090d16');
  ctx.fillStyle=bloom;ctx.fillRect(0,0,w,h);
  ctx.fillStyle='#535b6b80';for(let x=12;x<w;x+=29)for(let y=12;y<h;y+=29)ctx.fillRect(x,y,1.35,1.35);
  if(selected==='domain'){ctx.fillStyle='#d9c6ff';ctx.textAlign='center';ctx.font='600 36px system-ui';ctx.fillText('Domain Expansion',w/2,h/2);ctx.textAlign='start';return}
  if(selected==='teleport'){speedLines(ctx,w*.5,h*.5,w*.16,h*.8,t);return}
  if(selected==='cinema'){poster(ctx,w,h);return}
  if(selected==='ritual'){taiji(ctx,{x:w/2,y:h*.5,r:Math.min(w,h)*.36,at:now-1400-(t%2300)},now);return}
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
