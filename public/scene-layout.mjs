const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export function seedOf(id){let n=2166136261;for(const c of String(id))n=Math.imul(n^c.charCodeAt(0),16777619);n=Math.imul(n^(n>>>16),2246822507);n=Math.imul(n^(n>>>13),3266489909);return ((n^(n>>>16))>>>0)/4294967296;}
export const completedLecture=(time,duration)=>Number.isFinite(duration)&&duration>0&&time>=duration;
export function creationOrder(nodes){const ordered=[],done=new Set(),active=new Set(),byId=new Map(nodes.map(n=>[n.id,n]));function add(n){if(done.has(n.id)||active.has(n.id))return;active.add(n.id);const parent=byId.get(n.parentId);if(parent)add(parent);active.delete(n.id);done.add(n.id);ordered.push(n);}nodes.forEach(add);return ordered;}
export function constrainSatellite(body,parent,expanded=false){const t=Math.max(0,Math.min(1,Number(expanded))),dx=body.x-parent.x,dy=body.y-parent.y,d=Math.hypot(dx,dy),angle=d?Math.atan2(dy,dx):-.8,overlap=body.r*.3*(1-t),min=parent.r+body.r-overlap+4*t,max=parent.r+body.r-overlap+2*(1-t)+78*t,distance=clamp(d,min,max);return {...body,x:parent.x+Math.cos(angle)*distance,y:parent.y+Math.sin(angle)*distance};}
export function birthPose({kind,from,to,radius},progress){const t=clamp(progress,0,1),ease=t*t*(3-2*t),dx=to.x-from.x,dy=to.y-from.y,d=Math.hypot(dx,dy)||1,start=kind==='split'?(from.r||40)*.52:0,travel=start+(d-start)*ease;return {x:from.x+dx/d*travel,y:from.y+dy/d*travel,r:2+(radius-2)*Math.sin(t*Math.PI/2),neck:kind==='split'&&t>0&&t<1?Math.sin(t*Math.PI):0};}
export function reviewTopics(nodes){
 const byId=new Map(nodes.map(n=>[n.id,n])),children=new Map();
 for(const n of nodes){if(!children.has(n.parentId))children.set(n.parentId,[]);children.get(n.parentId).push(n);}
 const heads=new Set(nodes.filter(n=>!byId.has(n.parentId)||(children.get(n.id)||[]).length>=3).map(n=>n.id)),groups=new Map();
 for(const n of nodes){let head=n,seen=new Set([n.id]);while(!heads.has(head.id)&&byId.has(head.parentId)&&!seen.has(head.parentId)){head=byId.get(head.parentId);seen.add(head.id);}if(!groups.has(head.id))groups.set(head.id,{id:head.id,label:head.label,nodes:[]});groups.get(head.id).nodes.push(n);}
 const result=[];for(const group of groups.values())for(let i=0;i<group.nodes.length;i+=21)result.push({id:group.id+':'+i,label:group.label+(i?' · 续':''),headId:i?null:group.id,nodes:group.nodes.slice(i,i+21)});
 return result;
}
export function reviewLayout(nodes,{left=720,top=155}={}){
 const result=[],cards=[];let x=left;
 for(const topic of reviewTopics(nodes)){
  const main=topic.nodes.find(n=>n.id===topic.headId),others=topic.nodes.filter(n=>n!==main);
  const cols=Math.min(6,Math.max(3,Math.ceil(others.length/3))),rows=Math.max(1,Math.ceil(others.length/cols));
  const gap=155;
  const width=210+Math.max(1,cols)*gap,height=Math.max(350,150+rows*gap);
  const card={id:topic.id,label:topic.label,x:x-100,y:top-65,width:width+65,height};cards.push(card);
  if(main)result.push({...main,x:x-5,y:top+90,radius:Math.min(64,main.radius||40),reviewTopic:topic.id});
  others.forEach((n,i)=>result.push({...n,x:x+155+(i%cols)*gap,y:top+90+Math.floor(i/cols)*gap,radius:Math.max(34,Math.min(55,n.radius||40)),reviewTopic:topic.id}));
  x+=width+130;
 }
 result.cards=cards;return result;
}
export function similarTimeColor(a,b){const colors=n=>(n.occurrences||n.data?.occurrences||[]).map(o=>o.colorHSL).filter(Boolean);const other=new Set(colors(b));return colors(a).some(color=>other.has(color));}
export function filmNeck(a,b,reach=38){const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy),gap=d-a.r-b.r;if(!d||gap>reach||d<Math.abs(a.r-b.r)*.7)return null;const ux=dx/d,uy=dy/d,px=-uy,py=ux,width=Math.min(a.r,b.r)*clamp(.63-gap/(reach*3),.18,.7),ax=a.x+ux*a.r*.82,ay=a.y+uy*a.r*.82,bx=b.x-ux*b.r*.82,by=b.y-uy*b.r*.82,handle=Math.max(8,Math.hypot(bx-ax,by-ay)*.48);return `M${ax+px*width},${ay+py*width} C${ax+px*width+ux*handle},${ay+py*width+uy*handle} ${bx+px*width-ux*handle},${by+py*width-uy*handle} ${bx+px*width},${by+py*width} L${bx-px*width},${by-py*width} C${bx-px*width-ux*handle},${by-py*width-uy*handle} ${ax-px*width+ux*handle},${ay-py*width+uy*handle} ${ax-px*width},${ay-py*width} Z`;}
