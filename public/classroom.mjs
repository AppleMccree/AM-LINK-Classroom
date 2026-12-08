import {followRoom} from '/room-connection.mjs';
const $=id=>document.getElementById(id);
let disconnect;
const ids=new Set();
const time=ms=>[Math.floor(ms/60000),Math.floor(ms/1000)%60].map(n=>String(n).padStart(2,'0')).join(':');
function append(sentence){
 if(ids.has(sentence.id))return;
 ids.add(sentence.id);
 const row=document.createElement('li'),stamp=document.createElement('time');
 stamp.textContent=time(sentence.startMs)+' ';
 row.append(stamp,sentence.text);
 $('captions').append(row);
 row.scrollIntoView({block:'nearest'});
}
const roomStatus={running:'课堂进行中',paused:'课堂已暂停',interrupted:'教师语音连接中断',ended:'课堂已结束'};
function show(event){
 if(event.type==='STATE_SNAPSHOT'){
  $('title').textContent=event.name;
  ids.clear();$('captions').replaceChildren();
  event.segments.forEach(append);
  $('draft').textContent=event.interim?.[0]?.text||'';
  $('slide').textContent=event.slidePage?'PPT · 第 '+event.slidePage+' 页':'';
  $('status').textContent=roomStatus[event.status]||'已连接';
 }else if(event.type==='SUBTITLE_PARTIAL')$('draft').textContent=event.sentence.text;
 else if(event.type==='SUBTITLE_FINAL'){append(event.sentence);$('draft').textContent='';}
 else if(event.type==='SLIDE_CHANGED')$('slide').textContent='PPT · 第 '+event.page+' 页';
 else if(event.type==='ROOM_STATE'){$('status').textContent=roomStatus[event.status]||event.status;$('draft').textContent='';}
}
$('join').onsubmit=async event=>{
 event.preventDefault();
 disconnect?.();
 const code=$('code').value.trim();
 if(!/^\d{6}$/.test(code))return;
 $('status').textContent='正在连接…';
 try{
  const response=await fetch('/api/live/'+code+'/snapshot',{signal:AbortSignal.timeout(5000)});
  if(!response.ok)throw Error('找不到课堂');
  disconnect=followRoom(code,{message:show,status:text=>{$('status').textContent=text;}});
 }catch(error){$('status').textContent=error.message;}
};
const code=new URLSearchParams(location.search).get('room');
if(/^\d{6}$/.test(code||'')){$('code').value=code;$('join').requestSubmit();}
