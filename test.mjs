import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {lecturePositions,bottleSections} from './public/learning-model.mjs';
import {classroomStatus,appendClassroomEvent} from './public/classroom-state.mjs';
import {timelineX} from './public/knowledge-view.mjs';
import {validateSession} from './public/session-validation.mjs';

const nodes=Array.from({length:60},(_,i)=>({
 id:'n'+i,label:'知识点'+i,parentId:i<2?undefined:'n'+i%2,
 firstSeenMs:i*40000,importance:(i%10)/10,radius:30+(i%10)*2,occurrences:[]
}));
const positions=lecturePositions(nodes,2400000);
assert.equal(positions.at(-1).x,timelineX(nodes.at(-1).firstSeenMs,2400000));
assert.ok(positions.at(-1).x-positions[0].x>3000);
for(let i=0;i<positions.length;i++)for(let j=i+1;j<positions.length;j++){
 const a=positions[i],b=positions[j];
 assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>=a.radius+b.radius+35);
}
const earlier=lecturePositions(nodes.slice(0,20),800000);
assert.deepEqual(positions.slice(0,20),earlier);
const bottle=bottleSections(nodes);
const ordered=[...bottle.positions].sort((a,b)=>a.importance-b.importance);
for(let i=1;i<ordered.length;i++)assert.ok(ordered[i].y>=ordered[i-1].y);
assert.ok(bottle.positions.every(p=>p.x-p.radius>=75&&p.x+p.radius<=525));
for(let i=0;i<ordered.length;i++)for(let j=i+1;j<ordered.length;j++)
 assert.ok(Math.hypot(ordered[i].x-ordered[j].x,ordered[i].y-ordered[j].y)>=ordered[i].radius+ordered[j].radius+17);
assert.doesNotThrow(()=>bottleSections(nodes.map(node=>({...node,importance:.5}))));
assert.equal(classroomStatus({desktopStreaming:true,liveStatus:'running',durationMs:1000},{at:1000}),'直播 · 正在上课');
assert.equal(classroomStatus({desktopStreaming:true,liveStatus:'paused',durationMs:1000},{at:1000}),'直播 · 教师已暂停');
const state={segments:[],settledBatches:[],events:[],elapsedMs:0};
appendClassroomEvent(state,{type:'SUBTITLE_FINAL',sentence:{id:'s1',text:'课文',startMs:0,endMs:1000}});
appendClassroomEvent(state,{type:'SUBTITLE_FINAL',sentence:{id:'s1',text:'课文',startMs:0,endMs:1000}});
assert.equal(state.segments.length,1);
appendClassroomEvent(state,{type:'ROOM_STATE',status:'interrupted'});
assert.equal(state.isLectureEnded,false);

const sqlite=new DatabaseSync(':memory:');
const sqlLog=[];
const db={
 prepare(sql){
  sqlLog.push(sql);
  const bind=(...args)=>({
   run:async()=>({meta:sqlite.prepare(sql).run(...args)}),
   first:async()=>sqlite.prepare(sql).get(...args),
   all:async()=>({results:sqlite.prepare(sql).all(...args)})
  });
  return {...bind(),bind};
 },
 async batch(queries){
  sqlite.exec('BEGIN');
  try{const results=[];for(const query of queries)results.push(await query.run());sqlite.exec('COMMIT');return results;}
  catch(error){sqlite.exec('ROLLBACK');throw error;}
 }
};
let fail=false,modelCalls=0,badQuote=false;
globalThis.fetch=async(url,options)=>{
 modelCalls++;
 assert.ok(String(url).startsWith('https://ws-test.ap-southeast-1.maas.aliyuncs.com/'));
 if(fail)return Response.json({error:{message:'Invalid API key'}},{status:401});
 const payload=JSON.parse(options.body);
 if(!payload.response_format)return Response.json({choices:[{message:{content:'OK'}}]});
 const input=JSON.parse(payload.messages[1].content);
 let output;
 if('question' in input){
  output={classroomAnswer:input.language==='en'?'The class explains control groups.':'课堂讲了对照组。',additionalExplanation:'AI explanation',
   sources:[{segmentId:input.segments[0].id,quote:badQuote?'老师没有说过这句话':input.segments[0].text}]};
 }else if(payload.messages[0].content.includes('每10分钟的阶段总结')){
  const label='细节'+input.segments[0].id;
  output={nodes:[{label:'对照组',id:input.known?.[0]?.id,level:'topic',importance:.95,segmentIds:input.segments.map(s=>s.id),explanation:'阶段主题'},
   {label,level:'concept',parentId:'对照组',importance:.4,segmentIds:[input.segments[0].id],explanation:'有依据的具体方法'}],edges:[]};
 }else{
  output={nodes:[{label:'对照组',id:input.known?.[0]?.id,level:'topic',importance:.9,segmentIds:input.segments.map(segment=>segment.id),explanation:'用于比较'}],edges:[]};
 }
 return Response.json({choices:[{message:{content:JSON.stringify(output)}}]});
};
const source=fs.readFileSync('deploy/_worker.js','utf8');
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const origin='https://classroom.example.test';
const ai={'X-AI-Key':'test-placeholder','X-AI-Model':'qwen3.8-flash','X-AI-Base':'https://ws-test.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1'};
const send=(path,body,headers={})=>worker.fetch(new Request(origin+path,body===undefined?{}:{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...headers},body:JSON.stringify(body)}),{CLASSROOM_DB:db});
const room=await (await send('/api/live/rooms',{name:'布局测试课'})).json();
const path='/api/live/'+room.roomCode;
const teacher={Authorization:'Bearer '+room.token};
Object.assign(ai,teacher);
assert.equal((await send(path+'/ai',{}, {'X-AI-Key':'test-placeholder','X-AI-Model':'qwen3.8-flash','X-AI-Base':'https://ws-test.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1'})).status,403);
assert.equal((await send(path+'/ai',{},ai)).status,200);
const savedConfig=sqlite.prepare('SELECT * FROM amlink_room_ai_v1').get();
assert.ok(!JSON.stringify(savedConfig).includes('test-placeholder'),'Stored credentials must be encrypted');
assert.equal((await send(path+'/knowledge',{})).status,403,'Students must not generate shared classroom knowledge');
const publish=event=>send(path+'/publish',event,teacher);
await publish({type:'ROOM_STATE',status:'running'});
await publish({type:'SUBTITLE_FINAL',sentence:{id:'s1',text:'对照组用于比较',startMs:0,endMs:60000}});
assert.equal((await send(path+'/summary',{},ai)).status,409);
const slide={type:'SLIDES_UPDATED',revision:'slides-1',slides:[{number:1,title:'对照组',text:'对照组和实验组'}]};
assert.equal((await send(path+'/publish',slide)).status,403);
assert.equal((await publish(slide)).status,200);
const snapshot=await (await send(path+'/snapshot')).json();
assert.equal(snapshot.status,'running');
assert.equal(snapshot.slides[0].text,slide.slides[0].text);
const incremental=await (await send(path+'/snapshot?after='+snapshot.seq)).json();
assert.equal(incremental.status,'running');
assert.equal(incremental.slides.length,1);
fail=true;
assert.notEqual((await send(path+'/knowledge',{},ai)).status,200);
fail=false;
const batch=await (await send(path+'/knowledge',{},ai)).json();
assert.equal(batch.state,'settled');
assert.equal(batch.batch.events[0].kind,'NODE_CREATED');
await publish({type:'SUBTITLE_FINAL',sentence:{id:'s2',text:'继续讲对照组',startMs:60000,endMs:90000}});
await publish({type:'ROOM_STATE',status:'paused'});
assert.equal((await send(path+'/summary',{},ai)).status,409);
await publish({type:'ROOM_STATE',status:'ended'});
assert.equal((await (await send(path+'/knowledge',{},ai)).json()).state,'settled');
assert.equal((await (await send(path+'/knowledge',{},ai)).json()).state,'done');
const summary=await (await send(path+'/summary',{},ai)).json();
assert.equal(summary.state,'settled',JSON.stringify(summary));
assert.ok(summary.summary.events.length);
const callsBeforeCache=modelCalls;
assert.equal((await (await send(path+'/summary',{},ai)).json()).state,'settled');
assert.equal(modelCalls,callsBeforeCache);
const all=await (await send(path+'/snapshot')).json();
assert.equal(all.events.filter(e=>e.type==='KNOWLEDGE_SETTLED').length,2);
assert.equal(all.events.filter(e=>e.type==='COURSE_SUMMARY').length,1);
let answer=await send('/api/classroom/ask',{roomCode:room.roomCode,endMs:60000,selection:'对照组',question:'What is it?',language:'en'},ai);
assert.equal(answer.status,200);
answer=await answer.json();
assert.equal(answer.language,'en');
assert.equal(answer.sources[0].segmentId,'s1');
assert.ok(answer.sources.every(source=>source.endMs<=60000));
badQuote=true;
assert.equal((await send('/api/classroom/ask',{roomCode:room.roomCode,endMs:60000,selection:'对照组',question:'解释',language:'zh'},ai)).status,502);
for(const route of ['/','/classroom','/teacher','/study-tools.mjs','/classroom-state.mjs'])assert.equal((await send(route)).status,200);
for(let trial=0;trial<2;trial++){
 badQuote=false;
 const minutes=trial===0?72:21,stageCount=Math.floor(minutes/10);
 const newRoom=await (await send('/api/live/rooms',{name:'阶段验收'+trial})).json(),p='/api/live/'+newRoom.roomCode;
 const h={Authorization:'Bearer '+newRoom.token};
 await send(p+'/ai',{}, {...ai,...h});
 await send(p+'/publish',{type:'ROOM_STATE',status:'running'},h);
 for(let i=0;i<minutes;i++)await send(p+'/publish',{type:'SUBTITLE_FINAL',sentence:{id:'stage-s'+i,text:'对照组的具体方法'+i,startMs:i*60000,endMs:(i+1)*60000}},h);
 let stages=[];
 for(let i=0;i<minutes+stageCount+3;i++){
  const response=await send(p+'/knowledge',{},h),result=await response.json();assert.equal(response.status,200,JSON.stringify(result));
  if(result.state==='waiting')break;
  if(result.batch?.stage)stages.push(result.batch);
 }
 assert.deepEqual(stages.map(s=>s.endMs),Array.from({length:stageCount},(_,i)=>(i+1)*600000));
 for(const stage of stages){assert.ok(stage.events.some(e=>e.payload.parentId));assert.ok(stage.events.filter(e=>e.kind!=='EDGE_CREATED').every(e=>e.payload.stageEndMs<=e.availableAtMs));}
 const snapshot=await (await send(p+'/snapshot')).json();
 assert.equal(snapshot.status,'running');assert.equal(snapshot.events.filter(e=>e.stage).length,stageCount);
 const calls=modelCalls;assert.equal((await (await send(p+'/knowledge',{},h)).json()).state,'waiting');assert.equal(modelCalls,calls);
 const beforeIdle=sqlLog.length;
 for(let idle=0;idle<12;idle++)await send(p+'/knowledge',{},h);
 assert.ok(!sqlLog.slice(beforeIdle).some(sql=>sql==='SELECT seq,event FROM live_events WHERE room=? ORDER BY seq'),'Idle generation must not scan whole course');
 const beforePolls=sqlLog.length;
 for(let poll=0;poll<12;poll++)await send(p+'/snapshot?after='+snapshot.seq);
 assert.ok(!sqlLog.slice(beforePolls).some(sql=>sql.startsWith('SELECT event FROM live_events WHERE room=? AND json_extract')),'Warm empty polls must reuse metadata');
 const studentAnswer=await send('/api/classroom/ask',{roomCode:newRoom.roomCode,endMs:minutes*60000,selection:'对照组',question:'解释',language:'zh'});
 assert.equal(studentAnswer.status,200,'Student Q&A must use teacher credentials without student API headers');
 const publicSnapshot=JSON.stringify(snapshot);assert.ok(!publicSnapshot.includes('test-placeholder')&&!publicSnapshot.includes(newRoom.token),'Student snapshots must not contain teacher secrets');
 const received={segments:[],settledBatches:[],events:[]};
 for(const e of snapshot.events)appendClassroomEvent(received,e);
 assert.equal(received.settledBatches.length,minutes+stageCount,'Minute and stage batches at the same boundary both survive');
 assert.equal(new Set(received.events.map(e=>e.id)).size,received.events.length);
 const restored=validateSession({version:1,name:'阶段回放验收',durationMs:minutes*60000,windowMs:60000,segments:received.segments,events:received.events,processed:received.settledBatches.map(b=>b.endMs),slides:[]});
 assert.ok(restored.events.some(e=>e.payload.stageEndMs===1200000));
}
console.log('Passed layout spread, collision clearance, stable anchors, bottle importance, live state, PPT synchronization, knowledge retries, end-of-class summary/cache, evidence-backed Q&A and replay isolation tests.');
