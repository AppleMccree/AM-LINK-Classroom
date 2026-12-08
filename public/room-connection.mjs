export function followRoom(code,{message,status}){
 let closed=false,timer,after=0,roomId,ended=false,lost=false;
 async function poll(){
  try{
   const response=await fetch('/api/live/'+code+'/snapshot?after='+after,{
    cache:'no-store',signal:AbortSignal.timeout(5000)
   });
   if(!response.ok)throw Error(response.status===404?'找不到课堂，请检查课堂码':'课堂连接暂不可用');
   const snapshot=await response.json();
   if(closed)return;
   if(roomId&&roomId!==snapshot.roomId){closed=true;status('课堂码已变更，请重新加入');return;}
   if(!roomId){message(snapshot);roomId=snapshot.roomId;}
   else{
    for(const event of snapshot.events)message(event);
    if(lost)message({type:'CONNECTION_STATE',status:snapshot.status});
   }
   lost=false;
   after=snapshot.seq;
   ended=snapshot.status==='ended';
  }catch(error){
   if(!closed){lost=true;status(error.message+'，正在重试…');}
  }
  if(!closed)timer=setTimeout(poll,document.hidden?60000:ended?30000:1500);
 }
 void poll();
 return ()=>{closed=true;clearTimeout(timer);};
}
