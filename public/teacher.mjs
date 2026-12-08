import {setupTeacherLanguage} from '/teacher-language.mjs';
import {readPptx} from '/pptx.mjs';
import {followRoom} from '/room-connection.mjs';
import {originalTranscriptMarkdown} from '/teacher-transcript.mjs';

const $=id=>document.getElementById(id);
const {t,set}=setupTeacherLanguage();
const server=await fetch('/api/live/status').then(r=>r.ok?r.json():null).catch(()=>null);
const manual=server?.editableAsr===true;
const sync=server?.classroomSync===true;
let pending=Promise.resolve();
function publish(event){
 if(!sync||!room?.token)return pending;
 const {roomCode,token}=room;
 pending=pending.then(async()=>{
  for(let attempt=0;attempt<3;attempt++){
   try{
    await json('/api/live/'+roomCode+'/publish',{body:event,token,timeout:5000});
    set('syncState','已连接');if(event.type==='ROOM_STATE'&&event.status==='running')knowledgeDoneRoom=null;if(event.type==='SUBTITLE_FINAL'||event.type==='ROOM_STATE')scheduleKnowledge();return;
   }catch{set('syncState','同步失败');}
  }
 });
 return pending;
}
let relay,micTesting=false;
let reconnectTimer,reconnecting=false,reconnectGeneration=0,reconnectAttempts=0,connectedAt=0;
let slides=[],images=[],termFile,room,disconnect,capture,abResult;
let busy=false,receiving=false,audioSeq=0,queued=0,queue=Promise.resolve();
const finals=new Set();
const resumeKey='amlinkTeacherRoom';
const saveRoom=()=>{
 try{if(room)sessionStorage.setItem(resumeKey,JSON.stringify({roomCode:room.roomCode,token:room.token}));}catch{}
};
// Monitor the server queue; this tab never drives model generation.
let knowledgeTimer,knowledgeWorking=false,knowledgeDoneRoom,knowledgeConfigFingerprint;
const knowledgeNotice=document.createElement('p');knowledgeNotice.className='material-note';knowledgeNotice.setAttribute('role','status');
const knowledgeRetry=document.createElement('button');knowledgeRetry.type='button';knowledgeRetry.textContent='重试知识整理';knowledgeRetry.hidden=true;
const knowledgePanel=document.createElement('details');knowledgePanel.innerHTML='<summary>课堂知识生成</summary><p>每分钟提取知识，每 10 分钟整理阶段结构；服务器持续处理，学生端共享同一份结果，退出后也不停止。</p><p class="knowledge-progress"></p><a target="_blank" rel="noopener">预览课堂图谱 ↗</a>';
knowledgePanel.append(knowledgeNotice,knowledgeRetry);$('joinActions').after(knowledgePanel);
let teacherKnowledgeEvents=[],teacherStageEnds=new Set(),teacherKnowledgeRoom;
let teacherProcessedMs=0,teacherTranscriptMs=0;
function showKnowledge(event){
 if(teacherKnowledgeRoom!==room?.roomCode){teacherKnowledgeRoom=room?.roomCode;teacherKnowledgeEvents=[];teacherStageEnds=new Set();teacherProcessedMs=teacherTranscriptMs=0;knowledgePanel.open=!!room?.roomCode;}
 const batches=event.type==='STATE_SNAPSHOT'?(event.events||[]).filter(e=>e.type==='KNOWLEDGE_SETTLED'):event.type==='KNOWLEDGE_SETTLED'?[event]:[];
 for(const batch of batches){teacherProcessedMs=Math.max(teacherProcessedMs,batch.endMs);if(batch.stage)teacherStageEnds.add(batch.endMs);const seen=new Set(teacherKnowledgeEvents.map(e=>e.id));teacherKnowledgeEvents.push(...batch.events.filter(e=>!seen.has(e.id)));}
 if(event.type==='STATE_SNAPSHOT')teacherTranscriptMs=Math.max(0,...event.segments.map(s=>s.endMs||0));
 if(event.type==='SUBTITLE_FINAL')teacherTranscriptMs=Math.max(teacherTranscriptMs,event.sentence.endMs||0);
 const nodeIds=new Set(teacherKnowledgeEvents.filter(e=>e.kind!=='EDGE_CREATED').map(e=>e.payload.id));
 knowledgePanel.querySelector('.knowledge-progress').textContent='已处理 '+Math.floor(teacherProcessedMs/60000)+' / '+Math.floor(teacherTranscriptMs/60000)+' 分钟 · '+nodeIds.size+' 个知识点 · 阶段总结 '+teacherStageEnds.size+' / '+Math.floor(teacherTranscriptMs/600000);
 if(teacherTranscriptMs-teacherProcessedMs>120000)knowledgePanel.open=true;
 knowledgePanel.querySelector('a').href=room?.roomCode?'/classroom?room='+room.roomCode:'/classroom';
}
knowledgeRetry.onclick=async()=>{try{if(room?.token)await json('/api/live/'+room.roomCode+'/job',{body:{},token:room.token});knowledgeDoneRoom=null;scheduleKnowledge();}catch(error){knowledgeNotice.textContent=error.message;}};
function scheduleKnowledge(delay=0){clearTimeout(knowledgeTimer);if(sync&&room?.roomCode&&knowledgeDoneRoom!==room.roomCode&&!knowledgeWorking)knowledgeTimer=setTimeout(advanceKnowledge,delay);}
async function advanceKnowledge(){
 if(knowledgeWorking||!room?.roomCode)return;
 const code=room.roomCode;knowledgeWorking=true;knowledgeRetry.hidden=true;let delay=10000;
 try{
  const key=$('asrKey').value.trim(),workspace=$('asrWorkspace').value.trim().toLowerCase();
  const headers=key&&workspace?{'X-AI-Key':key,'X-AI-Model':'qwen3.8-flash','X-AI-Base':'https://'+workspace+'.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1'}:{};
  const fingerprint=code+'|'+key+'|'+workspace;
  if(key&&workspace&&knowledgeConfigFingerprint!==fingerprint){await json('/api/live/'+code+'/ai',{body:{},headers,token:room.token});knowledgeConfigFingerprint=fingerprint;}
  const result=await json('/api/live/'+code+'/job',{token:room.token});
  if(room?.roomCode!==code)return;
  if(result.state==='done'){knowledgeDoneRoom=code;knowledgeNotice.textContent='课后知识整理已完成';return;}
  const clockWarning=!result.schedulerLastTick||Date.now()-result.schedulerLastTick>180000?'后台调度尚未响应，请稍候或检查服务状态。':'';
  knowledgeNotice.textContent=result.lastError||clockWarning;
  if(result.lastError||clockWarning){knowledgePanel.open=true;knowledgeRetry.hidden=false;}
 }catch(error){knowledgePanel.open=true;knowledgeNotice.textContent='知识整理暂未完成：'+error.message;knowledgeRetry.hidden=false;delay=30000;}
 finally{knowledgeWorking=false;if(room?.roomCode!==code||knowledgeDoneRoom!==code)scheduleKnowledge(delay);}
}
$('teacherKey').hidden=$('teacherKeyLabel').hidden=!server?.teacherKey;
$('manualAsr').hidden=!manual;
set('aiStatus',server?.cloudAsr||manual?'':'课堂服务未配置');
const bars=Array.from({length:40},()=>document.createElement('span'));
$('waveform').replaceChildren(...bars);
const levels=bars.map(()=>0);
function drawSignal(peak=0,active=false){
 const level=active&&Number.isFinite(peak)?Math.max(0,Math.min(peak,1)):0;
 if(active){levels.shift();levels.push(level);}else levels.fill(0);
 levels.forEach((value,i)=>{
  const height=value**.6;
  bars[i].style.setProperty('--height',(3+55*height)+'px');
  bars[i].style.setProperty('--ink',.26+.74*height);
 });
 $('volume').value=level;
 $('levelReadout').textContent=active?Math.round(level*100)+'%':'—';
}
const stampSeconds=seconds=>[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
function drawDuration(){ $('captureDuration').textContent=stampSeconds(Math.floor(audioSeq/10)); }
const auth=()=> $('teacherKey').value||undefined;
const path=action=>'/api/live/'+room.roomCode+'/'+action;
const language=()=>$('language').value.slice(0,2);
const terms=()=>[...new Set($('terms').value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean))].slice(0,45);
const settings=()=>({language:language(),terms:terms(),enhancement:$('enhance').checked?$('enhanceMode').value:'off'});
function controls(){
 const active=room&&room.status!=='ended';
 const configured=server?.cloudAsr||(manual&&$('asrKey').value.trim()&&$('asrWorkspace').value.trim());
 $('start').disabled=busy||active||micTesting||!configured;
 $('micTest').disabled=busy||!!active;
 $('aiTest').disabled=busy||active||!configured;
 for(const id of ['asrKey','asrWorkspace'])$(id).disabled=busy||(room?.status==='running'&&receiving);
 $('extractTerms').disabled=busy||active||!server?.cloudAsr||!slides.length;
 $('abTest').disabled=busy||active||!server?.cloudAsr||!terms().length||!$('abAudio').files.length||!$('enhance').checked;
 $('pause').disabled=busy||room?.status!=='running';
 $('resume').disabled=busy||reconnecting||!['paused','interrupted'].includes(room?.status);
 $('stop').disabled=busy||!active;
 $('slidePage').disabled=!active||!slides.length;
 $('liveSlide').hidden=!active||!slides.length;
 set('asrState',({running:'转录中',paused:'已暂停',interrupted:'已断开',ended:'已结束'})[room?.status]||(configured?'待机':'未配置'));
 for(const id of ['language','slides','enhance','enhanceMode','terms','microphone'])$(id).disabled=busy||(id!=='slides'&&!!active)||(id==='microphone'&&micTesting);
}
async function request(url,{body,token,headers={},timeout=12000}={}){
 const response=await fetch(url,{method:body===undefined?'GET':'POST',headers:{
  ...(body&&!(body instanceof ArrayBuffer)?{'Content-Type':'application/json'}:{}),
  ...(token?{Authorization:'Bearer '+token}:{}),...headers
 },body:body instanceof ArrayBuffer?body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(timeout)});
 if(!response.ok){const problem=await response.json().catch(()=>({}));const error=Error(problem.error||'课堂连接失败');error.status=response.status;throw error;}
 return response;
}
const json=async(url,options)=>(await request(url,options)).json();
function download(value,name,type){
 const url=URL.createObjectURL(new Blob([value],{type}));
 Object.assign(document.createElement('a'),{href:url,download:name}).click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function pageOptions(items){
 $('slidePage').replaceChildren(...items.map(s=>new Option(String(s.number)+(s.title?' · '+s.title:''),s.number)));
}
let slideReadGeneration=0;
$('slides').onchange=async()=>{
 const file=$('slides').files[0];
 if(!file)return;
 const generation=++slideReadGeneration;
 set('slideStatus','正在读取课件，转录继续进行…');
 try{
  const nextImages=[];
  const nextSlides=await readPptx(await file.arrayBuffer(),undefined,{withNotes:true,images:nextImages});
  if(generation!==slideReadGeneration)return;
  if(!nextSlides.length)throw Error('课件没有可读取的页面');
  if(nextSlides.length>250)throw Error('请上传不超过 250 页的课件');
  const revision=crypto.randomUUID();
  if(room&&room.status!=='ended'&&manual&&sync){
   await json(path('publish'),{token:room.token,body:{
    type:'SLIDES_UPDATED',revision,
    slides:nextSlides.map(({number,title,text})=>({number,title:String(title||'').slice(0,200),text:String(text||title||'').slice(0,3000)}))
   }});
   room.slideRevision=revision;
  }
  slides=nextSlides;images=nextImages;termFile=null;
  pageOptions(slides);
  const page=slides[0].number;
  $('slidePage').value=page;
  if(room&&room.status!=='ended'){
   room.slidePage=page;
   await publish({type:'SLIDE_CHANGED',page});
  }
  set('slideStatus',()=>t('已读取 {n} 页').replace('{n}',slides.length)+(room&&room.status!=='ended'?' · 已同步课堂':''));
 }catch(error){set('slideStatus',error.message);}
 finally{controls();}
};
async function extract(){
 set('enhanceStatus','正在提取 PPT 术语…');
 const {terms:found}=await json('/api/live/ppt-terms',{body:{slides,images},token:auth(),timeout:50000});
 $('terms').value=found.join('\n');termFile=$('slides').files[0];
 set('enhanceStatus','已提取 '+found.length+' 项术语，可编辑。');
}
async function action(work,status='status'){
 if(busy)return;
 busy=true;controls();
 try{await work();}catch(e){set(status,e.message);}
 finally{busy=false;controls();}
}
$('extractTerms').onclick=()=>action(extract,'enhanceStatus');
for(const id of ['asrKey','asrWorkspace'])$(id).oninput=controls;
for(const id of ['terms','enhance','abAudio'])$(id).oninput=controls;
$('terms').addEventListener('input',()=>{termFile=$('slides').files[0];});
$('aiTest').onclick=()=>action(async()=>{
 set('aiTestResult','正在连接千问…');
 if(manual){const session=await openRelay();session.close();}
 else await json('/api/live/asr-check',{body:settings(),token:auth()});
 set('aiTestResult','千问已接受识别会话');
},'aiTestResult');
$('abTest').onclick=()=>action(async()=>{
 const s=settings(),file=$('abAudio').files[0];
 if(file.size>1000000)throw Error('请选择最多 30 秒的 PCM WAV');
 abResult=null;$('abSave').disabled=true;set('abStatus','正在对同一段音频运行 A 和 B…');
 const params=new URLSearchParams({language:s.language,enhancement:s.enhancement});
 abResult=await json('/api/live/asr-ab?'+params,{body:await file.arrayBuffer(),token:auth(),
  headers:{'X-AMLink-Terms':encodeURIComponent(JSON.stringify(s.terms))},timeout:95000});
 set('abStatus','测试完成。可保存原始识别结果供后续评分。');
 $('abSave').disabled=false;
},'abStatus');
$('abSave').onclick=()=>{if(abResult)download(JSON.stringify(abResult,null,2),'amlink-asr-ab.json','application/json');};
function append(sentence){
 if(finals.has(sentence.id))return;
 finals.add(sentence.id);
 const row=document.createElement('li'),time=document.createElement('time');
 const stamp=ms=>[Math.floor(ms/60000),Math.floor(ms/1000)%60].map(n=>String(n).padStart(2,'0')).join(':')+'.'+String(ms%1000).padStart(3,'0');
 time.textContent=stamp(sentence.startMs)+'–'+stamp(sentence.endMs);
 row.append(time,sentence.text+(sentence.slidePage?' · PPT '+sentence.slidePage:''));
 $('transcript').append(row);
 $('transcript').scrollTop=$('transcript').scrollHeight;
 set('recentText',()=>sentence.text);
 $('recentTime').textContent=stampSeconds(Math.floor(sentence.startMs/1000));
 $('export').disabled=false;
}
const states={running:'千问正在转录',paused:'课堂已暂停',interrupted:'语音连接中断，可重新连接',ended:'课堂已结束，可以导出 MD。'};
function applyState(state){
 Object.assign(room,state);
 if(room.status==='running'&&!receiving)room.status='interrupted';
 if(room.status!=='running'){receiving=false;drawSignal();}
 set('status',states[room.status]||room.status);
 controls();
}
function show(event){
 showKnowledge(event);
 if(['SUBTITLE_FINAL','ROOM_STATE','STATE_SNAPSHOT'].includes(event.type))scheduleKnowledge();
 if(event.type==='STATE_SNAPSHOT'){
  applyState(event);
  event.segments.forEach(append);
  $('draft').textContent=event.interim?.[0]?.text||'';
  $('export').disabled=false;
  if(event.slidePage)$('slidePage').value=event.slidePage;
 }else if(event.type==='SUBTITLE_PARTIAL')$('draft').textContent=event.sentence.text;
 else if(event.type==='SUBTITLE_FINAL'){append(event.sentence);$('draft').textContent='';}
 else if(event.type==='SLIDE_CHANGED')$('slidePage').value=event.page;
 else if(event.type==='ROOM_STATE'){
  applyState(event);
  if(event.message)set(event.status==='running'?'enhanceStatus':'status',event.message);
  if(event.status!=='running')$('draft').textContent='';
 }
}
function join(){
 disconnect?.();
 set('syncState','连接中');
 disconnect=followRoom(room.roomCode,{message:event=>{
  if(event.type==='STATE_SNAPSHOT')set('syncState','已同步');
  show(event);
 },status:message=>{if(message!=='已连接')set('syncState',message==='课堂码已变更'?message:'重连中');}});
 const url=new URL('/classroom',location.origin);
 url.searchParams.set('room',room.roomCode);
 $('joinLink').href=url.href;$('joinActions').hidden=false;
 set('room',()=>t('课堂码')+' '+room.roomCode);
}
$('copyJoin').onclick=async()=>{try{await navigator.clipboard.writeText($('joinLink').href);set('copyResult','链接已复制');}catch{set('copyResult','请从链接菜单复制');}};
async function prepareAudio(){
 const selected=$('microphone').value;
 const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,...(selected?{deviceId:{exact:selected}}:{})}});
 let context;
 try{
  context=new AudioContext({sampleRate:16000});
  if(context.sampleRate!==16000)throw Error(t('浏览器无法提供 16 kHz 音频'));
  await context.audioWorklet.addModule('/pcm-worklet.mjs');
  await context.resume();
  const input=context.createMediaStreamSource(stream),node=new AudioWorkletNode(context,'classroom-pcm'),mute=context.createGain();
  mute.gain.value=0;
  input.connect(node).connect(mute).connect(context.destination);
  node.port.onmessage=({data})=>{
   if(context.state!=='running')return;
   drawSignal(data.level,true);
   if(manual){if(receiving&&relay?.send(data.pcm)){audioSeq++;drawDuration();}return;}
   if(!receiving||queued>=25){
    if(receiving){receiving=false;applyState({status:'interrupted'});set('status','发送积压，未发送的音频可能缺失，请重连。');}
    return;
   }
   queued++;
   queue=queue.then(async()=>{
    if(!receiving)return;
    const seq=audioSeq+1;
    const send=()=>json(path('audio'),{body:data.pcm,token:room.token,headers:{'X-AMLink-Audio-Seq':String(seq)},timeout:4500});
    let result;
    try{result=await send();}catch(error){if(error.status)throw error;result=await send();}
    audioSeq=result.audioSeq;drawDuration();
   }).catch(error=>{receiving=false;applyState({status:'interrupted'});set('status',error.message);}).finally(()=>queued--);
  };
  return {stream,context,node,input,mute};
 }catch(error){stream.getTracks().forEach(track=>track.stop());await context?.close();throw error;}
}
async function microphones(){
 const selected=$('microphone').value;
 const devices=await navigator.mediaDevices?.enumerateDevices()||[];
 $('microphone').replaceChildren(new Option(t('默认设备'),''),...devices.filter(d=>d.kind==='audioinput'&&d.deviceId).map((d,i)=>new Option(d.label||t('麦克风')+' '+(i+1),d.deviceId)));
 if([...$('microphone').options].some(option=>option.value===selected))$('microphone').value=selected;
}
void microphones().catch(()=>{});
navigator.mediaDevices?.addEventListener('devicechange',()=>void microphones().catch(()=>{}));
async function releaseCapture(){
 receiving=false;drawSignal();
 const current=capture;
 capture=null;
 if(current){
  current.node.port.onmessage=null;
  current.stream.getTracks().forEach(track=>track.stop());
  await current.context.close();
 }
}
$('micTest').onclick=()=>action(async()=>{
 if(micTesting){
  micTesting=false;
  await releaseCapture();
  set('micTest','测试麦克风');
  set('status','准备就绪');
  return;
 }
 capture=await prepareAudio();
 micTesting=true;
 set('micTest','结束麦克风测试');
 set('status','请说话，查看麦克风波形。');
 void microphones().catch(()=>{});
});
function openRelay(onSentence=()=>{},onError=()=>{}){
 const url=new URL('/api/live/asr-stream',location.href);
 url.protocol=url.protocol==='https:'?'wss:':'ws:';
 const socket=new WebSocket(url);
 return new Promise((resolve,reject)=>{
  let ready=false,settled=false,finish;
  const deadline=setTimeout(()=>fail('语音连接超时'),15000);
  function fail(message){
   if(settled)return;
   settled=true;clearTimeout(deadline);socket.close();
   if(!ready)reject(Error(message));else if(finish)finish.reject(Error(message));else onError(message);
  }
  socket.onopen=()=>socket.send(JSON.stringify({type:'start',key:$('asrKey').value.trim(),workspace:$('asrWorkspace').value.trim(),...settings()}));
  socket.onerror=socket.onclose=()=>fail('语音连接已断开');
  socket.onmessage=({data})=>{
   const msg=JSON.parse(data);
   if(msg.type==='error'){fail(msg.error);return;}
   if(msg.type==='sentence'){onSentence(msg.sentence);return;}
   if(msg.type==='finished'){settled=true;finish?.resolve();socket.close();return;}
   if(msg.type!=='ready'||ready)return;
   ready=true;clearTimeout(deadline);
   resolve({send(pcm){
    if(socket.readyState!==1||socket.bufferedAmount>320000){fail('语音连接中断或音频积压');return false;}
    socket.send(pcm);return true;
   },finish(){return new Promise((done,failed)=>{
    if(settled||socket.readyState!==1){failed(Error('语音连接已断开'));return;}
    const timeout=setTimeout(()=>fail('等待最后一句字幕超时'),8000);
    finish={resolve(){clearTimeout(timeout);done();},reject(error){clearTimeout(timeout);failed(error);}};
    socket.send(JSON.stringify({type:'finish'}));
   });},close(){settled=true;socket.close();}});
  };
 });
}
async function connectManual(generation){
 const offset=audioSeq*100;
 const session=await openRelay(sentence=>{
   if(generation!==reconnectGeneration)return;
   const item={...sentence,startMs:offset+sentence.startMs,endMs:offset+(sentence.endMs??sentence.startMs),slidePage:room.slidePage,slideRevision:room.slideRevision};
   if(item.isFinal){if(!finals.has(item.id))room.segments.push(item);append(item);$('draft').textContent='';}
   else $('draft').textContent=item.text;
   void publish({type:item.isFinal?'SUBTITLE_FINAL':'SUBTITLE_PARTIAL',sentence:item});
 },message=>{
  if(generation!==reconnectGeneration)return;
  if(Date.now()-connectedAt>=30000)reconnectAttempts=0;
  relay=null;
  retryManual(generation,message);
 });
 if(generation!==reconnectGeneration){session.close();return;}
 relay=session;connectedAt=Date.now();reconnecting=false;
 receiving=true;applyState({status:'running'});void publish({type:'ROOM_STATE',status:'running',language:language()});
}
function retryManual(generation,message){
 if(generation!==reconnectGeneration)return;
 $('draft').textContent='';
 reconnecting=reconnectAttempts<3;
 applyState({status:'interrupted'});
 if(!reconnecting){
  set('status',message);
  void releaseCapture().catch(()=>{});
  return;
 }
 const attempt=++reconnectAttempts;
 set('asrState','重连中');
 set('status',()=>message+' · '+t('重连中')+' '+attempt+'/3');
 reconnectTimer=setTimeout(()=>{
  void connectManual(generation).catch(error=>retryManual(generation,error.message));
 },500*2**(attempt-1));
}
async function startManual(){
 const generation=++reconnectGeneration;
 reconnectAttempts=0;
 capture=await prepareAudio();
 try{
  set('status','正在连接千问…');
  await connectManual(generation);
 }catch(error){await releaseCapture();throw error;}
}
async function finishManual(status){
 clearTimeout(reconnectTimer);
 if(reconnecting){reconnectGeneration++;reconnecting=false;}
 const session=relay;relay=null;
 try{await releaseCapture();if(session)await session.finish();}
 finally{
  session?.close();
  applyState({status,...(status==='ended'?{endedAt:Date.now()}:{})});await publish({type:'ROOM_STATE',status,language:language()});
  $('draft').textContent='';
 }
}
$('start').onclick=()=>action(async()=>{
 if(manual){
  room={roomId:crypto.randomUUID(),name:$('lesson').value.trim()||'实时课堂',language:language(),startTimeUnix:Date.now(),segments:[],slidePage:slides[0]?.number};
  if(room.slidePage)$('slidePage').value=room.slidePage;
  audioSeq=0;drawDuration();finals.clear();$('transcript').replaceChildren();$('draft').textContent='';
  set('recentText','暂无字幕');$('recentTime').textContent='';$('export').disabled=true;
  try{
   if(sync){
    Object.assign(room,await json('/api/live/rooms',{body:{name:room.name}}));saveRoom();
    const url=new URL('/classroom',location.origin);
    url.searchParams.set('room',room.roomCode);
    $('joinLink').href=url.href;
    $('joinActions').hidden=false;
    set('room',()=>t('课堂码')+' '+room.roomCode);
    if(slides.length){room.slideRevision=crypto.randomUUID();await publish({type:'SLIDES_UPDATED',revision:room.slideRevision,slides:slides.map(({number,title,text})=>({number,title:String(title||'').slice(0,200),text:String(text||title||'').slice(0,3000)}))});}
   }
   await startManual();$('captureSettings').open=false;
  }catch(error){room=null;throw error;}
  return;
 }
 try{
  if(slides.length&&$('enhance').checked&&termFile!==$('slides').files[0]&&!terms().length)await extract();
  capture=await prepareAudio();
  room=await json('/api/live/rooms',{body:{name:$('lesson').value.trim(),slides,...settings()},token:auth(),timeout:25000});
  finals.clear();$('transcript').replaceChildren();$('draft').textContent='';$('export').disabled=true;
  set('recentText','暂无字幕');$('recentTime').textContent='';
  audioSeq=room.audioSeq;drawDuration();receiving=true;saveRoom();join();
  $('captureSettings').open=false;
  if(['hotwords','context'].includes(room.enhancementApplied))set('enhanceStatus',room.enhancementApplied==='context'?'已启用上下文增强':'已启用热词增强');
  applyState(room);void microphones().catch(()=>{});
 }catch(error){await releaseCapture();throw error;}
});
$('pause').onclick=()=>action(async()=>{
 if(manual)return finishManual('paused');
 receiving=false;await queue;
 applyState(await json(path('pause'),{body:{},token:room.token}));
 await releaseCapture();
});
$('resume').onclick=()=>action(async()=>{
 if(manual)return startManual();
 try{
  if(!capture)capture=await prepareAudio();
  await queue;
  const next=await json(path('resume'),{body:{reconnect:true},token:room.token,timeout:25000});
  audioSeq=next.audioSeq;drawDuration();receiving=true;applyState(next);
  if(['hotwords','context'].includes(next.enhancementApplied))set('enhanceStatus',next.enhancementApplied==='context'?'已启用上下文增强':'已启用热词增强');
 }catch(error){await releaseCapture();throw error;}
});
$('stop').onclick=()=>action(async()=>{
 if(manual)return finishManual('ended');
 await releaseCapture();await queue;
 show(await json(path('end'),{body:{},token:room.token}));
});
$('slidePage').onchange=async()=>{
 const page=Number($('slidePage').value);
 if(manual){room.slidePage=page;await publish({type:'SLIDE_CHANGED',page});return;}
 try{await json(path('slide'),{body:{page},token:room.token});}
 catch(error){set('status',error.message);}
};
$('export').onclick=()=>action(async()=>{
 const md=manual?originalTranscriptMarkdown(room):await (await request(path('export'),{token:room.token})).text();
 const name=room.name.replace(/[<>:"/\\|?*]/g,'-')||'AM-LINK';
 download(md,name+'.md','text/markdown;charset=utf-8');
});
try{
 const saved=JSON.parse(sessionStorage.getItem(resumeKey)||'null');
 if(saved?.roomCode&&saved.token&&server){
  room={...await json('/api/live/'+saved.roomCode+'/snapshot'),token:saved.token};
  slides=room.slides||[];pageOptions(slides);if(room.language)$('language').value=room.language;show(room);join();
  if(room.status==='running'){
   receiving=false;room.status='interrupted';
   set('status','已恢复字幕。点击继续或重连，重新打开麦克风。');
  }
 }
}catch{}
if(!room){
 set('syncState',manual?(sync?'待机':'未接入'):server?'待机':'未配置');
 if(!server?.cloudAsr&&!manual)set('status','课堂服务未配置');
}
controls();
