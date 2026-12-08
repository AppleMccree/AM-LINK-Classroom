import {seedOf} from './scene-layout.mjs';
import {timelineX} from './knowledge-view.mjs';
export function reviewFollowers(nodes,id,seconds){
 const source=nodes.find(node=>node.id===id);
 const anchor=source?.occurrences.at(-1)?.startTime;
 if(!Number.isFinite(anchor))return [];
 return nodes.flatMap(node=>{
  if(node.id===id||!(node.parentId===id||source.parentId===node.id||
   source.relatedNodeIds?.includes(node.id)||node.relatedNodeIds?.includes(id)))return [];
  const distance=Math.min(...node.occurrences.map(item=>Math.abs(item.startTime-anchor)));
  return distance<=seconds?[{id:node.id,distance}]:[];
 }).sort((a,b)=>a.distance-b.distance||a.id.localeCompare(b.id)).slice(0,3).map(node=>node.id);
}
export function bottleSections(nodes){
 const bottom=Math.max(1040,320+nodes.length*25);
 const positions=bottleLayout(nodes,{left:75,right:525,top:215,bottom});
 return {positions,sections:[],left:65,bottom:Math.max(bottom,...positions.map(p=>p.y+p.radius+32))};
}
const clamp=x=>Math.max(0,Math.min(1,Number(x)||0));
export const knowledgeRadius=(importance,volume=0)=>24+60*Math.pow(clamp(importance),2.2)+4*clamp(volume);
export const timePalette=Object.freeze(['#8BDCFF','#FFBD36','#00C795','#DF80BA','#2059C6','#F16B4B']);
export const timeColor=(seconds,duration)=>timePalette[Math.min(timePalette.length-1,Math.floor(clamp(seconds/(duration>0?duration:1))*timePalette.length))];
export function projectKnowledge(graph,segments,durationMs,overrides={}){
 const maxDuration=Math.max(1,...graph.nodes.map(n=>n.explainedDurationMs||0));
 const maxFrequency=Math.max(1,...graph.nodes.map(n=>n.segmentIds?.length||0));
 const degree=id=>graph.edges.filter(e=>e.sourceId===id||e.targetId===id).length;
 const maxDegree=Math.max(1,...graph.nodes.map(n=>degree(n.id)));
 return graph.nodes.map(n=>{const evidence=segments.filter(s=>n.segmentIds.includes(s.id)).sort((a,b)=>a.startMs-b.startMs),volume=clamp(n.knowledgeVolume??Math.min(1,(n.explainedDurationMs||60000)/300000));const importance=clamp(overrides[n.id]??(n.importanceSource==='preset'?n.importance:.55*(n.importance??.5)+.2*(n.explainedDurationMs||0)/maxDuration+.15*evidence.length/maxFrequency+.1*degree(n.id)/maxDegree));return {...n,summary:n.explanation||n.label,importance,knowledgeVolume:volume,occurrences:evidence.map(s=>({segmentId:s.id,startTime:s.startMs/1000,endTime:s.endMs/1000,colorHSL:timeColor(s.startMs/1000,durationMs/1000),transcriptZH:s.translation||s.text,transcriptEN:s.transcriptEN||'',slideImageUrl:s.slideImageUrl,keyExamples:[...new Set([...(s.keyExamples||[]),...(n.keyExamples||[]).filter(x=>x.segmentId===s.id).map(x=>x.text)])]})),relatedNodeIds:[...new Set(graph.edges.filter(e=>e.sourceId===n.id||e.targetId===n.id).map(e=>e.sourceId===n.id?e.targetId:e.sourceId))],status:'IN_LECTURE',x:0,y:0,vx:0,vy:0,radius:knowledgeRadius(importance,volume)};});
}
export function temporalNeighbors(nodes,id,threshold=180,dragging=false){if(!dragging)return [];const a=nodes.find(n=>n.id===id);if(!a)return [];return nodes.filter(b=>b.id!==id&&a.occurrences.some(x=>b.occurrences.some(y=>Math.abs(x.startTime-y.startTime)<=threshold))).map(n=>n.id);}
// A topic may have a visual anchor in several stages without duplicating stored knowledge.
export function lecturePresentation(graph){
 if(graph.nodes.some(n=>n.stageRender))return graph;
 const byId=new Map(graph.nodes.map(n=>[n.id,n])),groups=new Map(),nodes=graph.nodes.map(n=>({...n,stageRender:true}));
 for(const n of nodes.filter(n=>n.stageEndMs)){
  let root=n,seen=new Set([n.id]);while(byId.has(root.parentId)&&!seen.has(root.parentId)){root=byId.get(root.parentId);seen.add(root.id);}
  const key=n.stageEndMs+':'+root.id;if(!groups.has(key))groups.set(key,{root,stage:n.stageEndMs,members:[]});groups.get(key).members.push(n);
 }
 for(const group of groups.values()){
  const ids=new Set(group.members.map(n=>n.id));let anchor=group.members.find(n=>n.id===group.root.id);
  if(!anchor){
   const occurrences=[...new Map(group.members.flatMap(n=>n.occurrences||[]).map(o=>[o.segmentId,o])).values()];
   anchor={...group.root,id:'view-stage-'+group.stage+'-'+group.root.id,sourceId:group.root.id,isStageAnchor:true,stageRender:true,parentId:undefined,stageEndMs:group.stage,firstSeenMs:group.stage-600000,occurrences};nodes.push(anchor);
  }
  anchor.parentId=undefined;
  for(const n of group.members)if(n.id!==anchor.id&&!ids.has(n.parentId))n.parentId=anchor.id;
 }
 const edges=graph.edges.map(e=>{const target=nodes.find(n=>n.id===e.targetId);return e.relation==='parent-child'&&target?.stageEndMs?{...e,sourceId:target.parentId||e.sourceId}:e;});
 return {...graph,nodes,edges};
}
// Before a stage settles, new concepts remain small and follow first evidence.
export function lecturePositions(nodes,durationMs){
 nodes=lecturePresentation({nodes,edges:[]}).nodes;
 const ordered=nodes.filter(n=>!n.stageEndMs).sort((a,b)=>a.firstSeenMs-b.firstSeenMs||a.id.localeCompare(b.id));
 const placed=[];
 for(const node of ordered){
  const radius=node.incrementalBubble?Math.max(25,Math.min(38,node.radius*.7)):Math.max(30,node.radius);
  const x=timelineX(node.firstSeenMs||0,durationMs);
  const sign=seedOf(node.parentId||node.id)>.5?1:-1;
  const lanes=[sign*140,-sign*140,sign*255,-sign*255,sign*365,-sign*365];
  let position;
  for(let lane=0;!position;lane++){
   const y=320+(lanes[lane]??sign*(365+(lane-lanes.length+1)*125));
   const candidate={...node,x,y,radius,fullRadius:radius};
   if(placed.every(other=>Math.hypot(other.x-x,other.y-y)>=other.radius+radius+36)){
    position=candidate;
   }
  }
  placed.push(position);
 }
 // Completed ten-minute windows form separate, readable big/small clusters.
 const staged=nodes.filter(n=>n.stageEndMs),byStage=new Map(staged.map(n=>[n.id,n])),groups=new Map();
 for(const n of staged){let root=n,seen=new Set([n.id]);while(byStage.has(root.parentId)&&byStage.get(root.parentId).stageEndMs===n.stageEndMs&&!seen.has(root.parentId)){root=byStage.get(root.parentId);seen.add(root.id);}const key=n.stageEndMs+':'+root.id;if(!groups.has(key))groups.set(key,{root,nodes:[]});groups.get(key).nodes.push(n);}
 const perStage=new Map();
 for(const group of [...groups.values()].sort((a,b)=>a.root.stageEndMs-b.root.stageEndMs||a.root.id.localeCompare(b.root.id))){
  const stage=group.root.stageEndMs,index=perStage.get(stage)||0;perStage.set(stage,index+1);
  const main={...group.root,radius:Math.max(58,group.root.radius)},children=group.nodes.filter(n=>n.id!==main.id).sort((a,b)=>b.importance-a.importance||a.id.localeCompare(b.id));
  const local=[{...main,x:0,y:0,fullRadius:main.radius}];
  let i=0,ring=0,extent=main.radius;
  while(i<children.length){const radius=main.radius+65+ring*115,count=Math.min(children.length-i,Math.max(5,Math.floor(2*Math.PI*radius/110)));
   for(let k=0;k<count;k++){const n=children[i++],angle=-Math.PI/2+k/count*2*Math.PI;const r=Math.max(25,Math.min(43,n.radius*.7));local.push({...n,x:Math.cos(angle)*radius,y:Math.sin(angle)*radius,radius:r,fullRadius:r});extent=Math.max(extent,radius+r);}ring++;
  }
  const x=timelineX(stage-600000+(index%2?450000:150000));let y=320+(index%2?1:-1)*(extent+65)+Math.floor(index/2)*(extent*2+100);
  let attempt=0;
  while(local.some(n=>placed.some(p=>Math.hypot(x+n.x-p.x,y+n.y-p.y)<n.radius+p.radius+30)))y+=(index%2?1:-1)*(extent*2+80),attempt++;
  placed.push(...local.map(n=>({...n,x:x+n.x,y:y+n.y})));
 }
 const byId=new Map(placed.map(node=>[node.id,node]));
 return nodes.map(node=>byId.get(node.id));
}
export function bottleLayout(nodes,{left=75,right=525,top=215,bottom=1040}={}){
 const ordered=[...nodes].sort((a,b)=>a.importance-b.importance||a.id.localeCompare(b.id));
 const placed=[];
 let previousY=top;
 for(const node of ordered){
  const radius=node.radius;
  const target=top+radius+clamp(node.importance)*Math.max(100,bottom-top-radius*2-35);
  const seed=seedOf(node.id);
  const xs=Array.from({length:32},(_,i)=>left+radius+((seed+i*.61803398875)%1)*(right-left-radius*2));
  let y=Math.max(target,previousY),x;
  while(x===undefined){
   x=xs.find(candidate=>placed.every(other=>Math.hypot(candidate-other.x,y-other.y)>=radius+other.radius+18));
   if(x===undefined)y+=10;
  }
  placed.push({...node,x,y,targetY:target});
  previousY=y;
 }
 return placed;
}
const norm=s=>String(s).toLowerCase().replace(/[\s\p{P}]/gu,'');
export function synonymous(a,b){return [a.label,...a.aliases||[]].some(x=>[b.label,...b.aliases||[]].some(y=>norm(x)===norm(y)));}
export function mergeKnowledge(nodes,sourceId,targetId){const a=nodes.find(n=>n.id===sourceId),b=nodes.find(n=>n.id===targetId);if(!a||!b||sourceId===targetId||!synonymous(a,b))throw Error('仅可融合重复或同义概念');if(a.parentId===b.id||b.parentId===a.id)throw Error('不能融合存在父子关系的概念');const added=a.occurrences.filter(o=>!b.occurrences.some(x=>x.segmentId===o.segmentId)).length,combinedVolume=Math.min(1,b.knowledgeVolume+a.knowledgeVolume*added/Math.max(1,a.occurrences.length));const occurrences=[...new Map([...b.occurrences,...a.occurrences].map(o=>[o.segmentId,o])).values()].sort((x,y)=>x.startTime-y.startTime);return nodes.filter(n=>n.id!==sourceId).map(n=>{const value=n.id===targetId?{...n,demoDuplicate:false,occurrences,segmentIds:occurrences.map(o=>o.segmentId),aliases:[...new Set([...(a.aliases||[]),...(b.aliases||[]),a.label])],knowledgeVolume:combinedVolume,radius:knowledgeRadius(b.importance),relatedNodeIds:[...a.relatedNodeIds,...b.relatedNodeIds]}:{...n};value.parentId=value.parentId===sourceId?targetId:value.parentId;value.relatedNodeIds=[...new Set(value.relatedNodeIds.map(id=>id===sourceId?targetId:id))].filter(id=>id!==value.id);return value;});}
export function splitKnowledge(nodes,id,detail,newId){const p=nodes.find(n=>n.id===id);if(!p||!detail)return nodes;const source=p.occurrences.filter(o=>o.keyExamples.includes(detail));if(!source.length)return nodes;const volume=Math.max(.05,p.knowledgeVolume*.28);return [...nodes,{...p,id:newId,label:detail.length>12?detail.slice(0,12)+'…':detail,summary:detail,parentId:p.id,knowledgeVolume:volume,radius:knowledgeRadius(p.importance*.7),importance:p.importance*.7,occurrences:structuredClone(source),segmentIds:source.map(o=>o.segmentId),relatedNodeIds:[p.id],aliases:[]}];}
export function applyEdits(nodes,events=[],time=Infinity){let result=structuredClone(nodes);for(const e of events.filter(e=>e.timestamp<=time).sort((a,b)=>a.timestamp-b.timestamp)){if(e.type==='CREATE_SYNONYM_DEMO'){const original=result.find(n=>n.id===e.targetNodeId);if(original&&!result.some(n=>n.id===e.id))result.push({...structuredClone(original),id:e.id,demoDuplicate:true});}if(e.type==='SPLIT_SATELLITE')result=splitKnowledge(result,e.targetNodeId,e.detail,e.id);if(e.type==='DENSITY_OVERRIDE')result=result.map(n=>n.id===e.targetNodeId?{...n,importance:clamp(e.value),radius:knowledgeRadius(e.value)}:n);if(e.type==='MERGE_NODES'){try{result=mergeKnowledge(result,e.targetNodeId,e.secondaryNodeId);}catch{}}}return result;}
