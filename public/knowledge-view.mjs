function parentMap(graph){const ids=new Set(graph.nodes.map(n=>n.id)),parents=new Map();for(const n of graph.nodes)if(n.parentId&&ids.has(n.parentId)&&n.parentId!==n.id)parents.set(n.id,n.parentId);for(const e of graph.edges)if(e.relation==='parent-child'&&ids.has(e.sourceId)&&ids.has(e.targetId)&&e.sourceId!==e.targetId&&!parents.has(e.targetId))parents.set(e.targetId,e.sourceId);return parents;}
function intervalDuration(segments){let duration=0,end=-Infinity;for(const s of [...segments].sort((a,b)=>a.startMs-b.startMs)){duration+=Math.max(0,s.endMs-Math.max(end,s.startMs));end=Math.max(end,s.endMs);}return duration;}
export function aggregateConcept(graph,id,segments=[]){
 const node=graph.nodes.find(n=>n.id===id);if(!node)return null;const parents=parentMap(graph),descendants=new Set([id]);let changed=true;while(changed){changed=false;for(const [child,parent]of parents)if(descendants.has(parent)&&!descendants.has(child)){descendants.add(child);changed=true;}}
 const members=graph.nodes.filter(n=>descendants.has(n.id)),segmentIds=[...new Set(members.flatMap(n=>n.segmentIds||[]))],evidence=segments.filter(s=>segmentIds.includes(s.id));
 return {...node,segmentIds,explainedDurationMs:intervalDuration(evidence),descendantCount:members.length-1,slideNumbers:[...new Set(members.flatMap(n=>n.slideNumbers||[]))],firstSeenMs:evidence.length?Math.min(...evidence.map(s=>s.startMs)):node.firstSeenMs??0};
}
export function timelineX(ms,durationMs=600000){return 150+Math.max(0,ms)/60000*84;}
export function timelineCamera(){return {x:30,y:0,w:1670,h:640};}
function timelineExtent(durationMs,frame){return frame||{x:30,w:Math.max(1670,timelineX(durationMs,durationMs)+150)};}
export function canPanTimeline(view,durationMs,frame=null){return view.w<timelineExtent(durationMs,frame).w-.01;}
export function panTimeline(view,delta,durationMs,frame=null){if(!canPanTimeline(view,durationMs,frame))return {...view};const extent=timelineExtent(durationMs,frame);return {...view,x:Math.max(extent.x,Math.min(extent.x+extent.w-view.w,view.x-delta))};}
export function zoomTimeline(view,factor,durationMs,frame=null){if(frame&&(view.w>frame.w+.01||Math.abs(view.h/view.w-frame.h/frame.w)>.001))view={...frame};const width=Math.max(frame?frame.w*.18:400,Math.min(frame?frame.w:15000,view.w*factor)),height=view.h*width/view.w;let next={x:view.x+(view.w-width)/2,y:view.y+(view.h-height)/2,w:width,h:height};if(canPanTimeline(next,durationMs,frame))next=panTimeline(next,0,durationMs,frame);else if(frame)next.x=frame.x;else if(width<=1670+.01)next.x=30;return next;}
export function overviewGraph(graph,segments=[],durationMs=600000){
 const parents=parentMap(graph);const rootOf=id=>{const visited=new Set();while(parents.has(id)){if(visited.has(id))return [...visited].sort()[0];visited.add(id);id=parents.get(id);}return id;};
 const roots=[...new Set(graph.nodes.map(n=>rootOf(n.id)))],nodes=roots.map((id,index)=>{const n=aggregateConcept(graph,id,segments);return {...n,position:{x:timelineX(n.firstSeenMs,durationMs),y:index%2?475:175}};});
 const edges=new Map();for(const e of graph.edges){let sourceId=rootOf(e.sourceId),targetId=rootOf(e.targetId);if(sourceId===targetId)continue;if(sourceId>targetId)[sourceId,targetId]=[targetId,sourceId];const id=`topic:${sourceId}:${targetId}`;const old=edges.get(id);edges.set(id,{id,sourceId,targetId,relation:'related',evidenceSegmentIds:[...new Set([...(old?.evidenceSegmentIds||[]),...(e.evidenceSegmentIds||[])])]});}
 return {nodes,edges:[...edges.values()],totalConcepts:graph.nodes.length};
}
export function readingContext(graph,nodeId,segmentId,segments,currentTimeMs){const node=aggregateConcept(graph,nodeId,segments);const segment=segments.find(s=>s.id===segmentId&&s.endMs<=currentTimeMs);if(!node||!segment||!node.segmentIds.includes(segmentId))return null;return {nodeLabel:node.label,segment:{...segment},currentTimeMs};}
export function focusLayout(items,parentRadius,page=0,pageSize=8){
 const totalPages=Math.max(1,Math.ceil(items.length/pageSize)),currentPage=Math.max(0,Math.min(totalPages-1,page)),shown=items.slice(currentPage*pageSize,(currentPage+1)*pageSize),count=shown.length;
 const r=parentRadius*Math.min(.23,.42/Math.sqrt(Math.max(1,count))),ring=count===1?0:parentRadius*Math.min(.5,.28+count*.0275);
 return {totalPages,page:currentPage,items:shown.map((item,i)=>{const angle=-Math.PI/2+i/Math.max(1,count)*Math.PI*2+.13;return {item,x:Math.cos(angle)*ring,y:Math.sin(angle)*ring+parentRadius*.15,r};})};
}
