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


const src=fs.readFileSync('deploy/_worker.js','utf8');
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const {default:scheduler}=await import('./scheduler.mjs');
const origin='https://classroom.example.test',env={CLASSROOM_DB:db};
const send=(path,body,headers={})=>worker.fetch(new Request(origin+path,{method:body===undefined?'GET':'POST',headers:{Origin:origin,'Content-Type':'application/json',...headers},...(body===undefined?{}:{body:JSON.stringify(body)})}),env);
let minuteCalls=0,stageCalls=0,summaryCalls=0,failStage=true,failMinute=false;
globalThis.fetch=async(url,options)=>{
 if(String(url).startsWith(origin))return worker.fetch(new Request(url,options),env);
 const p=JSON.parse(options.body),input=JSON.parse(p.messages[1].content);
 const isStage=p.messages[0].content.includes('每10分钟的阶段总结'),isMinute=!isStage&&!p.messages[0].content.includes('现在课堂已经结束');
 if(isStage){stageCalls++;if(failStage)return Response.json({error:{message:'Synthetic outage'}},{status:503});}
 else if(isMinute){minuteCalls++;if(failMinute)return Response.json({error:{message:'Synthetic outage'}},{status:503});}
 else summaryCalls++;
 return Response.json({choices:[{message:{content:JSON.stringify({nodes:[{id:input.known?.[0]?.id,label:'测试主题',level:'topic',importance:.7,explanation:'课堂定义',segmentIds:input.segments.map(s=>s.id)}],edges:[]})}}]});
};
const room=await (await send('/api/live/rooms',{name:'后台无人浏览模拟验证'})).json();
const base='/api/live/'+room.roomCode,teacher={Authorization:'Bearer '+room.token};
await send(base+'/ai',{}, {...teacher,'X-AI-Key':'background-test-placeholder','X-AI-Model':'qwen3.8-flash','X-AI-Base':'https://ws-test.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1'});
await send(base+'/publish',{type:'ROOM_STATE',status:'running'},teacher);
for(let i=0;i<21;i++)await send(base+'/publish',{type:'SUBTITLE_FINAL',sentence:{id:'test-'+i,text:'定义及方法'+i,startMs:i*60000,endMs:(i+1)*60000}},teacher);
assert.equal((await send(base+'/job')).status,403);
assert.equal((await send(base+'/background',{})).status,403);
const realNow=Date.now;let clock=realNow();Date.now=()=>clock;
// From here onward, no teacher/student browser requests run. Only server ticks.
for(let i=0;i<5;i++){await scheduler.scheduled({}, {...env,CLASSROOM_ORIGIN:origin});clock+=61000;}
assert.equal(sqlite.prepare('SELECT end_ms FROM amlink_knowledge_v2 WHERE room=?').get(room.roomId).end_ms,1260000,'Stage outage must not starve minute work');
failStage=false;
await scheduler.scheduled({}, {...env,CLASSROOM_ORIGIN:origin});clock+=61000;
await scheduler.scheduled({}, {...env,CLASSROOM_ORIGIN:origin});clock+=61000;
assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM live_events WHERE room=? AND json_extract(event,'$.stage')=1").get(room.roomId).n,2);
await send(base+'/publish',{type:'SUBTITLE_FINAL',sentence:{id:'tail',text:'最后十秒总结',startMs:1260000,endMs:1270000}},teacher);
await send(base+'/publish',{type:'ROOM_STATE',status:'ended'},teacher);
await scheduler.scheduled({}, {...env,CLASSROOM_ORIGIN:origin});
const done=sqlite.prepare('SELECT active FROM amlink_jobs_v1 WHERE room=?').get(room.roomId);
assert.equal(done.active,0);
assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM live_events WHERE room=? AND json_extract(event,'$.type')='COURSE_SUMMARY'").get(room.roomId).n,1);
const calls=minuteCalls+stageCalls+summaryCalls;
clock+=61000;await scheduler.scheduled({}, {...env,CLASSROOM_ORIGIN:origin});assert.equal(minuteCalls+stageCalls+summaryCalls,calls,'Finished jobs must not call AI again');
const snap=await (await send(base+'/snapshot')).json();
assert.equal(snap.segments.length,22);assert.ok(snap.events.some(e=>e.type==='COURSE_SUMMARY'));
assert.ok(!JSON.stringify(snap).includes('background-test-placeholder'));
// New classroom content reactivates a completed job, with saved AI config intact.
await send(base+'/publish',{type:'ROOM_STATE',status:'running'},teacher);
await send(base+'/publish',{type:'SUBTITLE_FINAL',sentence:{id:'rejoin',text:'继续补充定义',startMs:1270000,endMs:1330000}},teacher);
failMinute=true;await scheduler.scheduled({}, {...env,CLASSROOM_ORIGIN:origin});
assert.ok(sqlite.prepare('SELECT last_error FROM amlink_jobs_v1 WHERE room=?').get(room.roomId).last_error);
failMinute=false;clock+=61000;await Promise.all([scheduler.scheduled({}, {...env,CLASSROOM_ORIGIN:origin}),scheduler.scheduled({}, {...env,CLASSROOM_ORIGIN:origin})]);
assert.equal(sqlite.prepare('SELECT end_ms FROM amlink_knowledge_v2 WHERE room=?').get(room.roomId).end_ms,1330000);
assert.ok(sqlite.prepare('SELECT ciphertext FROM amlink_room_ai_v1 WHERE room=?').get(room.roomId).ciphertext);
const finishedMinutes=minuteCalls;
assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM live_events WHERE room=? AND final_id='knowledge-v2:'||(SELECT through_seq FROM amlink_knowledge_v2 WHERE room=?)").get(room.roomId,room.roomId).n,1);
const idleModelCalls=minuteCalls+stageCalls+summaryCalls;clock+=61000;
await scheduler.scheduled({}, {...env,CLASSROOM_ORIGIN:origin});assert.equal(minuteCalls+stageCalls+summaryCalls,idleModelCalls);
const plan=sqlite.prepare('EXPLAIN QUERY PLAN SELECT j.room,r.code,r.token FROM amlink_jobs_v1 j JOIN live_rooms r ON r.id=j.room WHERE j.active=1 AND j.next_run<=? AND j.lease_until<=? ORDER BY j.next_run LIMIT 4').all(clock,clock);
assert.ok(plan.some(p=>p.detail.includes('amlink_jobs_due')));assert.ok(plan.some(p=>p.detail.includes('live_rooms_id')));
Date.now=realNow;
const report={checkedAt:new Date().toISOString(),noBrowserGeneration:true,processedMinutes:21,stages:2,finalPartialMinute:true,summaryPersisted:true,rejoinRestored:true,retryRecovered:true,teacherOnlyJobs:true,productionMutated:false,minuteCalls,stageCalls,summaryCalls};
console.log(JSON.stringify(report));
