export const formatTime=ms=>{const s=Math.floor(ms/1000);return `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;};
const normalize=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu,'');
const unique=a=>[...new Set(a)];
export function parseTranscript(md){
 if(typeof md!=='string'||md.length>2000000)throw new Error('转录需为 2 MB 以内的文本');
 const stamp='\\d{1,3}:\\d{2}(?::\\d{2})?(?:[.,]\\d{1,3})?';
 const re=new RegExp(`^\\s*(?:[-*#>]+\\s*)?(?:\\*\\*)?[\\[（(]?(${stamp})(?:\\s*(?:-->|[-–—~～至])\\s*(${stamp}))?[\\]）)]?(?:\\*\\*)?\\s*[:：|]?\\s*(.*)$`);
 const time=s=>{const p=s.replace(',','.').split(':').map(Number);if(p.slice(1).some(n=>n>=60))throw new Error(`无效时间戳：${s}`);return Math.round(p.reduce((a,b)=>a*60+b,0)*1000);};
 const rows=[];const warnings=[];let batchEnd=0;
 for(const line of md.replace(/^\uFEFF/,'').split(/\r?\n/)){const batch=line.match(/^##\s+\[[^\]]+[-–]([\d:.]+)\]\s+Batch #\d+/i);if(batch){batchEnd=Math.max(batchEnd,time(batch[1]));continue;}const m=line.match(re);if(m){const startMs=time(m[1]);if(rows.length&&startMs<=rows.at(-1).startMs)throw new Error('时间戳必须严格递增，请合并同一时间的内容');rows.push({startMs,endMs:m[2]?time(m[2]):null,text:m[3]});}else if(rows.length&&line.trim()&&!/^\s*```/.test(line))rows.at(-1).text+='\n'+line.trim();}
 if(!rows.length)throw new Error('未找到时间戳，请使用 [00:00–00:20] 内容 或 [00:00] 内容');
 const segments=rows.map((s,i)=>{if(s.endMs===null){s.endMs=rows[i+1]?.startMs??s.startMs+10000;warnings.push(`第 ${i+1} 段缺少结束时间，已${rows[i+1]?'按下一时间戳':'估算为 10 秒'}补齐`);}if(s.endMs<=s.startMs||!s.text.trim())throw new Error(`第 ${i+1} 段时间范围或正文为空`);const [original,translation]=s.text.split(/\s+\|\s+ZH:\s+/);return {...s,id:`s${i+1}`,text:original.replace(/^EN:\s*/, '').trim(),...(translation?{translation}:{})};});
 return {segments,warnings,durationMs:Math.max(batchEnd,...segments.map(s=>s.endMs))};
}
export function makeWindows(segments,windowMs=60000){
 if(![30000,60000,90000].includes(windowMs))throw new Error('不支持的窗口');
 const duration=Math.max(0,...segments.map(s=>s.endMs));const out=[];
 for(let start=0;start<duration;start+=windowMs){const end=Math.min(start+windowMs,duration);out.push({startMs:start,endMs:end,segments:segments.filter(s=>s.endMs>start&&s.endMs<=end)});}return out;
}
export function validateAnalysis(raw,segments,known=[],slides=[]){
 if(!raw||!Array.isArray(raw.nodes)||!Array.isArray(raw.edges)||raw.nodes.length>24||raw.edges.length>80)throw new Error('AI 输出结构无效');
 const ids=new Set(segments.map(s=>s.id));const pageIds=new Set(slides.map(s=>s.number));const knownIds=new Set(known.map(n=>n.id));
 const checkEvidence=a=>{if(!Array.isArray(a)||!a.length||a.some(id=>!ids.has(id)))throw new Error('AI 引用了不属于当前窗口的转录证据');return unique(a);};
 const nodes=raw.nodes.map(n=>{if(typeof n.label!=='string'||!n.label.trim()||n.label.length>80)throw new Error('AI 概念名称无效');if(n.id&&!knownIds.has(n.id))throw new Error('AI 引用了未知已有概念');if(n.parentId&&!knownIds.has(n.parentId)&&!raw.nodes.some(p=>p.label===n.parentId))throw new Error('父概念引用无效');if(n.explanation!==undefined&&typeof n.explanation!=='string')throw new Error('解释必须为文本');if(n.aliases!==undefined&&(!Array.isArray(n.aliases)||n.aliases.some(a=>typeof a!=='string'||a.length>80)))throw new Error('概念别名无效');if(n.importance!==undefined&&(!Number.isFinite(n.importance)||n.importance<0||n.importance>1))throw new Error('课堂重点评分无效');if(n.level!==undefined&&!['topic','concept'].includes(n.level))throw new Error('知识分类层级无效');if(n.level==='concept'&&!n.parentId&&!known.find(k=>k.id===n.id)?.parentId)throw new Error('子概念需要归属知识分类');if(n.knowledgeVolume!==undefined&&(!Number.isFinite(n.knowledgeVolume)||n.knowledgeVolume<0||n.knowledgeVolume>1))throw Error('知识量评分无效');const examples=n.keyExamples??[];if(!Array.isArray(examples)||examples.length>6||examples.some(x=>typeof x?.text!=='string'||!x.text.trim()||x.text.length>400||!n.segmentIds.includes(x.segmentId)||!segments.some(s=>s.id===x.segmentId&&s.text.includes(x.text))))throw Error('课堂例子缺少原文证据');const pages=n.slideNumbers??[];if(!Array.isArray(pages)||pages.some(p=>!pageIds.has(p)))throw new Error('AI 引用了不存在的课件页');return {id:n.id,label:n.label.trim(),level:n.level,importance:n.importance??.5,knowledgeVolume:n.knowledgeVolume,keyExamples:examples,importanceReason:String(n.importanceReason??'').slice(0,400),aliases:n.aliases??[],parentId:n.parentId,explanation:(n.explanation??'').slice(0,1500),slideExplanation:String(n.slideExplanation??'').slice(0,1500),slideNumbers:unique(pages),segmentIds:checkEvidence(n.segmentIds)};});
 const names=new Map(),keys=new Map();for(const k of known)for(const name of [k.label,...(k.aliases||[])])names.set(normalize(name),k.id);for(const n of nodes){const key=n.id||[n.label,...n.aliases].map(x=>names.get(normalize(x))).find(Boolean)||'new:'+normalize(n.label);keys.set(n,key);for(const name of [n.label,...n.aliases])names.set(normalize(name),key);}const parentKey=x=>knownIds.has(x)?x:names.get(normalize(x)),parents=new Map(known.map(k=>[k.id,k.parentId||null]));for(const n of nodes){const key=keys.get(n);if(!parents.get(key))parents.set(key,n.parentId?parentKey(n.parentId):null);}for(const id of parents.keys()){const seen=new Set([id]);let parent=parents.get(id);while(parent){if(seen.has(parent))throw Error('父子关系不能形成循环');seen.add(parent);parent=parents.get(parent);}}
 const refs=new Set([...knownIds,...nodes.map(n=>n.label)]);
 const edges=raw.edges.map(e=>{if(!refs.has(e.sourceId)||!refs.has(e.targetId)||!['parent-child','related'].includes(e.relation))throw new Error('AI 关系引用无效');return {sourceId:e.sourceId,targetId:e.targetId,relation:e.relation,segmentIds:checkEvidence(e.segmentIds)};});return {nodes,edges};
}
export function graphAt(events,ms){
 const nodes=new Map(),edges=new Map();for(const e of events){if(e.availableAtMs>ms)continue;if(e.kind==='EDGE_CREATED')edges.set(e.payload.id,structuredClone(e.payload));else nodes.set(e.payload.id,structuredClone(e.payload));}
 return {nodes:[...nodes.values()],edges:[...edges.values()].filter(e=>nodes.has(e.sourceId)&&nodes.has(e.targetId))};
}
export function applyAnalysis(events,analysis,segments,availableAtMs){
 const state=graphAt(events,Infinity),nodes=state.nodes;const next=[...events],refs=new Map(nodes.map(n=>[n.id,n.id]));
 const resolve=x=>refs.get(x)||nodes.find(n=>[n.label,...(n.aliases||[])].some(a=>normalize(a)===normalize(x)))?.id;
 for(const a of analysis.nodes){let n=nodes.find(n=>n.id===a.id)||nodes.find(n=>[a.label,...(a.aliases||[])].some(s=>[n.label,...(n.aliases||[])].some(t=>normalize(s)===normalize(t))));const created=!n;
 if(!n){const index=nodes.length;n={id:`c${index+1}`,label:a.label,aliases:[],segmentIds:[],firstSeenMs:Math.min(...segments.filter(s=>a.segmentIds.includes(s.id)).map(s=>s.startMs)),availableAtMs,parentId:undefined,index};const startX=150+n.firstSeenMs/60000*135;const parent=nodes.find(p=>p.id===resolve(a.parentId));const ys=parent?.position?.y>320?[445,575,195,65]:[195,65,445,575];for(let row=1;row<100;row++)ys.push(65-row*130,575+row*130);for(const y of ys){const candidate={x:startX,y};if(nodes.every(other=>{const p=other.position||nodePosition(other);return Math.hypot(p.x-candidate.x,p.y-candidate.y)>125;})){n.position=candidate;break;}}nodes.push(n);}
 refs.set(a.label,n.id);if(a.id)refs.set(a.id,n.id);
 const segmentIds=unique([...n.segmentIds,...a.segmentIds]);const evidence=segments.filter(s=>segmentIds.includes(s.id)).sort((a,b)=>a.startMs-b.startMs);let duration=0,end=-1;for(const s of evidence){duration+=Math.max(0,s.endMs-Math.max(end,s.startMs));end=Math.max(end,s.endMs);}
 Object.assign(n,{knowledgeVolume:a.knowledgeVolume??Math.max(n.knowledgeVolume??0,.12+.8*Math.min(1,evidence.reduce((sum,s)=>sum+s.text.length,0)/1600)),keyExamples:[...new Map([...(n.keyExamples||[]),...(a.keyExamples||[])].map(x=>[x.segmentId+':'+x.text,x])).values()],level:a.level||n.level||(a.parentId?'concept':'topic'),importance:Math.max(n.importance??0,a.importance??.5),importanceReason:a.importanceReason||n.importanceReason||'根据当前讲解估计，需人工核对',aliases:unique([...n.aliases,...(a.aliases||[]),...(n.label!==a.label?[a.label]:[])]),segmentIds,explainedDurationMs:duration,lastSeenMs:Math.max(...evidence.map(s=>s.endMs)),explanation:a.explanation||n.explanation||'',slideExplanation:a.slideExplanation||n.slideExplanation||'',slideNumbers:unique([...(n.slideNumbers||[]),...(a.slideNumbers||[])])});
 if(a.parentId&&!n.parentId)n.parentId=resolve(a.parentId);
 next.push({id:`e${next.length+1}`,kind:created?'NODE_CREATED':'NODE_GROWN',availableAtMs,evidenceSegmentIds:a.segmentIds,payload:structuredClone(n)});
 }
 // Resolve parents introduced in this same window, after all names have been registered.
 for(const a of analysis.nodes){const n=nodes.find(n=>n.id===resolve(a.label));if(a.parentId&&n&&!n.parentId){n.parentId=resolve(a.parentId);const e=next.findLast(e=>e.payload.id===n.id);e.payload.parentId=n.parentId;}}
 for(const a of analysis.edges){let sourceId=resolve(a.sourceId),targetId=resolve(a.targetId);if(!sourceId||!targetId||sourceId===targetId)continue;if(a.relation==='related'&&sourceId>targetId)[sourceId,targetId]=[targetId,sourceId];const id=`${sourceId}:${targetId}:${a.relation}`;const old=state.edges.find(e=>e.id===id);const payload={id,sourceId,targetId,relation:a.relation,evidenceSegmentIds:unique([...(old?.evidenceSegmentIds||[]),...a.segmentIds])};next.push({id:`e${next.length+1}`,kind:'EDGE_CREATED',availableAtMs,evidenceSegmentIds:a.segmentIds,payload});}
 return next;
}
export function nodeRadius(n){return Math.min(92,26+Math.sqrt(Math.max(0,n.explainedDurationMs)/1000)*2.8+Math.min(1,Math.max(0,n.importance??.5))*15);}
export function nextBoundary(windows,processed,time,target){return windows.find(w=>w.endMs<=target&&(!processed.includes(w.endMs)||w.endMs>time));}
export function nodePosition(n){return {x:150+Math.floor(n.firstSeenMs/60000)*135+(n.index%2)*38,y:320+([ -1,1 ][n.index%2])*(n.parentId?190:115)};}
