// Durable job state belongs to the classroom, never to a browser tab.
const jobSchemaReady=new WeakSet();
async function ensureJobs(db){
 if(jobSchemaReady.has(db))return;
 await db.batch([
  db.prepare('CREATE TABLE IF NOT EXISTS amlink_jobs_v1 (room TEXT PRIMARY KEY, next_run INTEGER NOT NULL, version INTEGER NOT NULL DEFAULT 1, active INTEGER NOT NULL DEFAULT 1, lease TEXT, lease_until INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL, last_error TEXT NOT NULL DEFAULT \'\')'),
  db.prepare('CREATE INDEX IF NOT EXISTS amlink_jobs_due ON amlink_jobs_v1(active,next_run)'),
  db.prepare('CREATE INDEX IF NOT EXISTS live_rooms_id ON live_rooms(id)'),
  db.prepare('CREATE TABLE IF NOT EXISTS amlink_background_health_v1 (id INTEGER PRIMARY KEY CHECK(id=1), last_tick INTEGER NOT NULL)')
 ]);
 jobSchemaReady.add(db);
}
async function enqueueClassroom(env,room){
 const db=env.CLASSROOM_DB;await ensureJobs(db);const now=Date.now();
 await db.prepare('INSERT INTO amlink_jobs_v1(room,next_run,updated) VALUES (?,?,?) ON CONFLICT(room) DO UPDATE SET active=1,next_run=MIN(amlink_jobs_v1.next_run,excluded.next_run),version=amlink_jobs_v1.version+1,updated=excluded.updated').bind(room.id,now,now).run();
}
async function classroomJob(request,env,room){
 const db=env.CLASSROOM_DB;await ensureJobs(db);
 if(request.method==='POST')await enqueueClassroom(env,room);
 const row=await db.prepare('SELECT active,next_run,lease_until,updated,last_error FROM amlink_jobs_v1 WHERE room=?').bind(room.id).first();
 const health=await db.prepare('SELECT last_tick FROM amlink_background_health_v1 WHERE id=1').first();
 return studyJson({background:true,state:!row?'not-started':!row.active?'done':row.lease_until>Date.now()?'processing':'queued',lastError:row?.last_error||'',updatedAt:row?.updated||null,nextRunAt:row?.next_run||null,schedulerLastTick:health?.last_tick||null});
}
async function advanceBackground(request,env,room){
 const db=env.CLASSROOM_DB;await ensureJobs(db);
 const now=Date.now(),lease=crypto.randomUUID();
 const lock=await db.prepare('UPDATE amlink_jobs_v1 SET lease=?,lease_until=? WHERE room=? AND active=1 AND next_run<=? AND lease_until<=?').bind(lease,now+150000,room.id,now,now).run();
 if(!lock.meta.changes)return studyJson({state:'waiting'});
 const job=await db.prepare('SELECT version FROM amlink_jobs_v1 WHERE room=?').bind(room.id).first();
 let state='waiting',error='',delay=60000,active=1;
 try{
  const configured=await roomAIEnvironment(env,room);
  const response=await analyzeClassroom(request,configured,room);
  const result=await response.json();
  if(!response.ok)throw Error(result.error||'知识提取暂不可用');
  error=String(result.stageWarning||'').slice(0,300);
  state=result.retryMinutes?'settled':result.state;
  if(state==='done'){
   const summary=await classroomSummary(request,configured,room),output=await summary.json();
   if(!summary.ok)throw Error(output.error||'课后整理暂不可用');
   if(output.state==='settled'){active=0;state='done';error='';}
   else state='waiting';
  }
  if(state==='settled')delay=0;
 }catch(failure){
  // Never persist provider response bodies or credentials in the job status.
  error=/Key|配置|401|403/i.test(String(failure.message))?'教师 AI 配置未通过，请在教师端检查连接并保存。':'后台整理暂未完成，将自动重试；请在教师端检查 AI 连接。';
  state='retry';delay=60000;
 }
 const at=Date.now();
 await db.prepare('UPDATE amlink_jobs_v1 SET active=CASE WHEN version=? THEN ? ELSE 1 END,next_run=CASE WHEN version=? THEN ? ELSE MIN(next_run,?) END,lease=NULL,lease_until=0,updated=?,last_error=? WHERE room=? AND lease=?')
  .bind(job.version,active,job.version,at+delay,at,at,error,room.id,lease).run();
 return studyJson({state,error,background:true});
}
