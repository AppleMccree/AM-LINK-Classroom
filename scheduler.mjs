// Lightweight clock for AM-LINK. No model keys are copied to this service.
// Each request uses the existing teacher authorization, held only server-side.
export default {
 async fetch(){return Response.json({service:'amlink-background',version:'20261117',scheduled:true});},
 async scheduled(controller,env){
  const target = new URL(env.CLASSROOM_ORIGIN);
  if (target.protocol !== 'https:' || target.username || target.password || target.href !== target.origin + '/') {
   throw Error('CLASSROOM_ORIGIN must be an HTTPS origin');
  }
  const origin = target.origin;
  const db=env.CLASSROOM_DB;
  if(!db)throw Error('CLASSROOM_DB binding is required');
  await db.prepare('CREATE TABLE IF NOT EXISTS amlink_background_health_v1 (id INTEGER PRIMARY KEY CHECK(id=1), last_tick INTEGER NOT NULL)').run();
  await db.prepare('INSERT INTO amlink_background_health_v1(id,last_tick) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET last_tick=excluded.last_tick').bind(Date.now()).run();
  // The web app creates the queue on its first new classroom event/configuration.
  let jobs;
  try{({results:jobs}=await db.prepare('SELECT j.room,r.code,r.token FROM amlink_jobs_v1 j JOIN live_rooms r ON r.id=j.room WHERE j.active=1 AND j.next_run<=? AND j.lease_until<=? ORDER BY j.next_run LIMIT 4').bind(Date.now(),Date.now()).all());}
  catch(error){if(/no such table.*amlink_jobs_v1/i.test(error.message))return;throw error;}
  await Promise.all(jobs.map(async room=>{
   // Bound catch-up work, preserve fairness and leave retries to the next tick.
   for(let batch=0;batch<6;batch++){
    try{
     const response=await fetch(origin+'/api/live/'+room.code+'/background',{method:'POST',redirect:'error',headers:{Origin:origin,Authorization:'Bearer '+room.token,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(115000)});
     if(!response.ok){await response.body?.cancel();break;}
     const result=await response.json();
     if(result.state!=='settled')break;
    }catch{break;}
   }
  }));
 }
};
