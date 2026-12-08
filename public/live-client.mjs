import {followRoom} from '/room-connection.mjs';
import {appendClassroomEvent} from '/classroom-state.mjs';

const dialog=document.createElement('dialog');
dialog.className='panel live-join-dialog';
dialog.innerHTML='<form id="liveJoinForm"><h2>加入实时课堂</h2><label for="liveCode">六位课堂码</label><input id="liveCode" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required><div class="settings-buttons"><button class="primary">加入课堂</button><button type="button" id="liveCancel">关闭</button></div><p id="liveStatus" role="status"></p><a href="/teacher">我是教师，去开课</a></form>';
document.body.append(dialog);
const $=id=>document.getElementById(id);
const status=document.createElement('span');
status.className='material-note classroom-connection';
status.setAttribute('role','status');
$('startLiveRoom').after(status);
const lastRoomKey='amlinkLastLiveRoom';
const readLastRoom=()=>{try{return localStorage.getItem(lastRoomKey)||'';}catch{return '';}};
const resumeRoom=document.createElement('button');resumeRoom.type='button';resumeRoom.className='secondary';
function refreshResume(){const code=readLastRoom();resumeRoom.hidden=!/^\d{6}$/.test(code);resumeRoom.textContent='继续课堂 '+code;}
resumeRoom.onclick=()=>join(readLastRoom());status.before(resumeRoom);refreshResume();
const knowledgeStatus=document.createElement('span');
knowledgeStatus.className='material-note';
knowledgeStatus.setAttribute('role','status');
status.after(knowledgeStatus);
const retry=document.createElement('button');
retry.className='secondary';
retry.textContent='重试知识整理';
retry.hidden=true;
knowledgeStatus.after(retry);
let disconnect,activeRoom,state,headers,timer,request,waitingCode;
let generation=0,materialVersion=0,working=false,finished=false,summarized=false;
function emit(){
 if(state)window.dispatchEvent(new CustomEvent('amlink:live',{detail:state}));
}
function stop(){
 generation++;
 disconnect?.();
 disconnect=null;
 clearTimeout(timer);
 request?.abort();
 request=null;
 activeRoom=null;
 state=null;
 finished=false;
 summarized=false;
 retry.hidden=true;
 status.textContent='';
 knowledgeStatus.textContent='';
 window.dispatchEvent(new Event('amlink:live-leave'));
}
// Shared generation is driven by the teacher, never by each student.
function schedule(){}
function join(code){
 if(document.documentElement.dataset.amlinkReady!=='true'){waitingCode=code;return;}
 stop();
 const run=generation;
 activeRoom=code;
 try{localStorage.setItem(lastRoomKey,code);}catch{}
 refreshResume();
 $('liveStatus').textContent='正在加入课堂…';
 status.textContent='正在加入课堂…';
 window.dispatchEvent(new Event('amlink:knowledge-settings-request'));
 disconnect=followRoom(code,{
  status(text){
   if(run!==generation)return;
   status.textContent=text;
   $('liveStatus').textContent=text;
   if(state){state.status='reconnecting';emit();}
  },
  message(event){
   if(run!==generation)return;
   if(event.type==='STATE_SNAPSHOT'){
    state={
     roomCode:code,roomId:event.roomId,name:event.name,startTimeUnix:event.startTimeUnix,
     segments:[],settledBatches:[],events:[],elapsedMs:0,status:event.status||'connecting',
     slidePage:event.slidePage,slides:event.slides||[],isLectureEnded:event.status==='ended',
     draft:event.interim?.at(-1)?.text||''
    };
    for(const sentence of event.segments)appendClassroomEvent(state,{type:'SUBTITLE_FINAL',sentence});
    for(const item of event.events)if(['KNOWLEDGE_SETTLED','COURSE_SUMMARY'].includes(item.type))appendClassroomEvent(state,item);
    state.draft=event.interim?.at(-1)?.text||'';
    if(dialog.open)dialog.close();
    const url=new URL(location.href);
    url.searchParams.set('room',code);
    history.replaceState(null,'',url);
   }else if(!state)return;
   else appendClassroomEvent(state,event);
   if(event.type==='SUBTITLE_FINAL'||event.type==='SLIDES_UPDATED'){
    materialVersion++;finished=false;summarized=false;
   }
   const labels={running:'上课中',paused:'教师已暂停',interrupted:'语音连接中断',ended:'课堂已结束',connecting:'等待教师开课'};
   status.textContent='课堂 '+code+' · '+(labels[state.status]||'已连接')+(state.slidePage?' · PPT '+state.slidePage:'');
   const processedMs=Math.max(0,...state.settledBatches.map(b=>b.endMs));
   knowledgeStatus.textContent=state.elapsedMs-processedMs>120000?'知识整理仅完成 '+Math.floor(processedMs/60000)+' / '+Math.floor(state.elapsedMs/60000)+' 分钟，请查看教师端生成进度':'';
   emit();
   if(event.type!=='CONNECTION_STATE')schedule();
  }
 });
}
window.addEventListener('amlink:ready',()=>{
 if(waitingCode){const code=waitingCode;waitingCode=null;join(code);}
});
window.addEventListener('amlink:knowledge-settings',event=>{
 headers=event.detail;
 request?.abort();
 finished=false;
 summarized=false;
 if(!headers)return;
 schedule();
});
retry.onclick=()=>schedule();
$('startLiveRoom').onclick=()=>{if(!dialog.open)dialog.showModal();};
$('liveCancel').onclick=()=>dialog.close();
$('liveJoinForm').onsubmit=event=>{event.preventDefault();join($('liveCode').value.trim());};
for(const id of ['newBtn','startBtn','demoBtn','desktopTranscriptBtn'])$(id)?.addEventListener('click',()=>{stop();try{localStorage.removeItem(lastRoomKey);}catch{}refreshResume();},{capture:true});
const invited=new URLSearchParams(location.search).get('room')||readLastRoom();
if(/^\d{6}$/.test(invited||'')){
 $('liveCode').value=invited;
 if(document.readyState==='complete')join(invited);
 else window.addEventListener('load',()=>join(invited),{once:true});
}
