import {contentBounds,panCamera,clampCamera,zoomCamera,fitCamera} from './camera.mjs';
import {isLiveClass,classroomStatus} from '/classroom-state.mjs';
import {installStudyTools} from '/study-tools.mjs';
import {attachPinch} from '/gestures.mjs';
import {conceptActivation} from '/interaction-model.mjs';
import {validateSession} from '/session-validation.mjs';
import {initLanguage,getLanguage,setLanguage,addTranslations,refreshLanguage,translate} from '/i18n.mjs';
import {latestAnimationBatch,focusView,placedFocusPoints} from '/playback-tools.mjs';
import {lecturePositions,timePalette} from '/learning-model.mjs';
import {initSelects} from '/controls.mjs';
import {prepareDiagram,validateDiagram,diagramKey} from '/diagram.mjs';
import {demoDiagramForConcept} from '/diagram-demo.mjs';
import {DiagramPanel} from '/diagram-view.mjs';
import {parseTranscript,makeWindows,applyAnalysis,graphAt,formatTime,nextBoundary} from '/core.mjs';
import {readingContext,timelineX,timelineCamera,panTimeline,canPanTimeline,zoomTimeline} from '/knowledge-view.mjs';
import {LearningScene as BubbleScene} from '/learning-scene.mjs';
import {bottleAllowed,recordingMode,zoomAtPoint,undoLastEdit} from '/bubble-usability.mjs';
import {projectKnowledge,applyEdits} from '/learning-model.mjs';
import {professorSession,professorMd} from '/professor-demo.mjs';
import {inspectorHTML} from '/learning-inspector.mjs';
import {readPptx} from '/pptx.mjs';
import {demoAnalysis} from '/demo.mjs';
const $=id=>document.getElementById(id),NS='http://www.w3.org/2000/svg';
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let session=null,time=0,playing=false,busy=false,selected=null,stagedMd=null,stagedSlides=[],stagedPptName='',configured=false,epoch=0,toastTimer,db;
let view={x:0,y:0,w:1500,h:640},last=performance.now(),renderedAt=-Infinity,transcriptStamp=-1;
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
let apiCredentials=null,serverConfigured=false,analysisRequest=null,fileEpoch=0,mdTicket=0,pptTicket=0,importTicket=0,parsingMd=false,parsingPpt=false;
const personalRecords=new Map();
function cancelPendingWork(){analysisRequest?.abort();analysisRequest=null;fileEpoch++;mdTicket++;pptTicket++;importTicket++;parsingMd=false;parsingPpt=false;}
function apiHeaders(){return {'Content-Type':'application/json',...(session?.liveRoomCode?{'X-Classroom-Code':session.liveRoomCode}:{}),...(apiCredentials?{'X-AI-Key':apiCredentials.key,'X-AI-Model':apiCredentials.model,'X-AI-Base':apiCredentials.base}:{})};}
let focusTimer=null,focusedConcept=null;
let focusStack=[],overviewView=null,focusFrame=null,cameraFrame=0;
let workspaceMode='lecture',densityPreview=null,completionHandled=false;
let failedBatch=null,scrubbing=false;
let studyTools,useSummary=false,followLive=true;
function viewEvents(){return workspaceMode==='bottle'&&useSummary&&session?.summary?session.summary.events:session.events;}
const bubbleScene=new BubbleScene($('graph'),id=>openFocus(id),reduced);
bubbleScene.labelText=text=>translate(text);
bubbleScene.onDiagram=id=>openConceptDiagram(id);
bubbleScene.onManualMove=()=>{followLive=false;focusedConcept=null;cancelAnimationFrame(cameraFrame);};
bubbleScene.onInteriorDrag=()=>cancelAnimationFrame(cameraFrame);
bubbleScene.onDrag=()=>{clearTimeout(focusTimer);cancelAnimationFrame(cameraFrame);};
let diagramRequest=null,diagramEpoch=0;
const diagramPanel=new DiagramPanel($('diagramPanel'),{reduced,text:translate,narrative:$('diagramNarrative'),close:()=>hideDiagram(),retry:()=>openDiagram(selected),settings:()=>showSettings(),read:()=>{const id=diagramPanel.data?.steps[diagramPanel.step]?.segmentIds[0];if(id){diagramPanel.stop();openReading(id);}}});
function hideDiagram(){diagramEpoch++;diagramRequest?.abort();diagramRequest=null;diagramPanel.hide();}
async function openDiagram(id){
 hideDiagram();bubbleScene.pauseInterior();const run=diagramEpoch,activeSession=session;let payload,label='知识点';
 try{const graph=graphAt(session.events,workspaceMode==='bottle'?Infinity:time),node=learningNodes().find(n=>n.id===id);if(!node)throw Error('当前进度中没有这个知识点');label=node.label;payload=prepareDiagram({node,segments:session.segments.filter(s=>node.segmentIds.includes(s.id)&&s.endMs<=(workspaceMode==='bottle'?session.durationMs:time)),slides:session.slides.filter(s=>node.slideNumbers?.includes(s.number)).map(({number,text})=>({number,text:text.slice(0,4000)})),endMs:workspaceMode==='bottle'?session.durationMs:time});const key=diagramKey(payload);diagramPanel.loading(label);
 let data,cached=false;const entries=Array.isArray(session.diagrams)?session.diagrams:[],entry=entries.find(x=>x.key===key);
 if(entry){try{data=validateDiagram(entry.data,payload);cached=true;}catch{}}
 if(!data){if(session.mock)data=validateDiagram(demoDiagramForConcept({...payload,node:learningNodes().find(n=>n.id===id)},learningNodes()),payload);else{diagramRequest=new AbortController();const timeout=setTimeout(()=>diagramRequest?.abort(),95000);try{const r=await fetch('/api/diagram',{method:'POST',headers:apiHeaders(),body:JSON.stringify(payload),signal:diagramRequest.signal});const result=await r.json();if(!r.ok)throw Error(result.error||'图解生成失败');data=validateDiagram(result,payload);}finally{clearTimeout(timeout);}}
 if(run!==diagramEpoch||activeSession!==session)return;session.diagrams=[...entries.filter(x=>x.key!==key).slice(-15),{key,data}];await save();}
 if(run===diagramEpoch&&activeSession===session)diagramPanel.show(data,{sample:session.mock,cached});
 }catch(e){if(run===diagramEpoch&&activeSession===session)diagramPanel.error(label,e.name==='AbortError'?'图解生成超时，请重试。':e.message);}
}
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,7000);}
function modal(title,html){$('modalTitle').textContent=title;$('modalContent').innerHTML=html;$('modal').showModal();}
$('closeModal').onclick=()=>$('modal').close();
$('modal').addEventListener('click',e=>{if(e.target===$('modal'))$('modal').close();});
function storage(){return new Promise((resolve,reject)=>{let finished=false;const req=indexedDB.open('mlink-classroom-lab',1),timer=setTimeout(()=>{finished=true;reject(Error('浏览器存储响应超时'));},5000),fail=()=>{clearTimeout(timer);if(!finished){finished=true;reject(req.error||Error('浏览器存储暂不可用'));}};req.onupgradeneeded=()=>req.result.createObjectStore('experiments',{keyPath:'id'});req.onsuccess=()=>{clearTimeout(timer);if(finished){req.result.close();return;}finished=true;resolve(req.result);};req.onerror=fail;req.onblocked=fail;});}

async function savedSessions(includeDeleted=false){if(!db)return [];return new Promise((resolve,reject)=>{const req=db.transaction('experiments').objectStore('experiments').getAll();req.onsuccess=()=>resolve(req.result.filter(s=>includeDeleted||!s.deletedAt).sort((a,b)=>b.createdAt-a.createdAt));req.onerror=()=>reject(req.error);});}
async function save(){if(!db||!session||session.deletedAt)return;const snapshot=structuredClone(session);delete snapshot.desktopStreaming;snapshot.time=time;await new Promise((resolve,reject)=>{const tx=db.transaction('experiments','readwrite');tx.objectStore('experiments').put(snapshot);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);}).catch(()=>toast('浏览器存储已满，请导出实验 JSON 保存'));$('historyCount').textContent=(await savedSessions()).length;try{if(!snapshot.mock)localStorage.setItem('amlink-last-record',snapshot.id);}catch{}}
function makeSession(name,md,slides=[],mock=false){const p=parseTranscript(md);return {version:1,id:crypto.randomUUID(),name,createdAt:Date.now(),segments:p.segments,warnings:p.warnings,durationMs:p.durationMs,windowMs:Number($('windowSelect').value),slides,events:[],processed:[],metrics:[],mock,sourceMode:'replay'};}
function mountBase(s,at=0){cancelPendingWork();closeFocus(false);bubbleScene.clear();epoch++;session=s;failedBatch=null;scrubbing=false;last=performance.now();stagedPptName=s.pptName||'';time=at;playing=false;busy=false;selected=null;transcriptStamp=-1;stagedMd=null;$('windowSelect').value=String(s.windowMs);$('windowSelect').dispatchEvent(new Event('change')); $('startBtn').disabled=true;$('nodesLayer').replaceChildren();$('edgesLayer').replaceChildren();$('particlesLayer').replaceChildren();$('lectureTitle').textContent=s.name;$('modeBadge').textContent=s.mock?'内置示例':'AI 分析';$('modeBadge').className=s.mock?'badge':'badge real';$('modeBadge').title=s.mock?'预设演示数据，未调用 AI':'模型分析结果';$('lectureMeta').textContent=`${formatTime(s.durationMs)} · ${s.segments.length} 段转录${s.slides.length?' · '+s.slides.length+' 页课件':''}`;$('scrubber').max=s.durationMs;$('totalTime').textContent=formatTime(s.durationMs);drawAxis();fit();render(false);if(s.warnings.length)toast(s.warnings.length+' 段使用估算结束时间，请在实验中留意时间精度');}
function mount(s,at=0){useSummary=!!s.summary;followLive=true;if(desktopFeed&&s!==desktopFeed.record)disconnectDesktop();if(s.mock)addTranslations(Object.fromEntries(s.segments.filter(x=>x.transcriptEN).map(x=>[x.text,x.transcriptEN])));s.sourceMode=recordingMode(s);densityPreview=null;completionHandled=false;modeDOM('lecture');inspectorStamp='';mountBase(s,at);renderDetails();}
function loadDemo(at=2640000){const s=professorSession(Number($('windowSelect').value));mount(s,Math.min(typeof at==='number'?at:2640000,s.durationMs));}
$('windowSelect').onchange=async()=>{const windowMs=Number($('windowSelect').value);if(stagedMd||!session||session.windowMs===windowMs)return;if(busy){$('windowSelect').value=String(session.windowMs);$('windowSelect').dispatchEvent(new Event('change'));toast('当前批次正在分析，完成后可切换');return;}const original=session,at=time;playing=false;await save();if(session!==original||Number($('windowSelect').value)!==windowMs)return;if(session.mock){loadDemo(at);toast(`已切换为 ${windowMs/1000} 秒批次`);}else{const next={...session,id:crypto.randomUUID(),createdAt:Date.now(),windowMs,events:[],processed:[],metrics:[],diagrams:[],time:0};mount(next);toast(`已切换为 ${windowMs/1000} 秒批次，点击播放从头分析；原记录已保存`);}await save();};
function drawAxis(){const duration=session.durationMs,width=timelineX(duration,duration)+60;let html=`<line x1="80" y1="320" x2="${width}" y2="320" stroke="url(#axisGradient)" stroke-width="2" marker-end="url(#arrow)"/>`;for(let i=0;i<=duration;i+=Math.max(60000,Math.ceil(Math.min(duration,1800000)/600000)*60000)){const x=timelineX(i,duration);html+=`<line x1="${x}" y1="315" x2="${x}" y2="325" stroke="#554b30"/><text x="${x}" y="348" text-anchor="middle" font-size="11" fill="#8d8577">${formatTime(i)}</text>`;}html+='<g id="classMarker"><circle r="12" fill="#d5b85c" opacity=".6"/><circle r="5" fill="#d5b85c"/></g>';$('axisLayer').innerHTML=html;const stops=timePalette.map((color,i)=>color+' '+(i/timePalette.length*100)+'% '+((i+1)/timePalette.length*100)+'%');$('scrubber').style.setProperty('--time-bands','linear-gradient(90deg,'+stops.join(',')+')');$('timeTicks').innerHTML=timePalette.map((color,i)=>{const start=formatTime(duration*i/timePalette.length),end=formatTime(duration*(i+1)/timePalette.length);return '<span style="color:'+color+'" title="'+start+'–'+end+'">'+start+'<span class="time-band-end">–'+end+'</span></span>';}).join('');}
function fit(overview=false){
 const graph=$('graph');
 if(isLiveClass(session)&&!overview){
  const w=Math.max(1100,Math.min(1670,(graph.clientWidth||1000)*1.6));
  const h=w/((graph.clientWidth||1500)/(graph.clientHeight||640));
  view={x:Math.max(30,timelineX(time,session.durationMs)-w*.72),y:320-h/2,w,h};
  applyView();
  return;
 }
 const positions=lecturePositions(learningNodes(Infinity),session.durationMs);
 const left=Math.min(30,...positions.map(point=>point.x-point.radius-60));
 const right=Math.max(1670,timelineX(session.durationMs,session.durationMs)+100,...positions.map(point=>point.x+point.radius+60));
 const top=Math.min(-90,...positions.map(point=>point.y-point.radius-55));
 const bottom=Math.max(730,...positions.map(point=>point.y+point.radius+55));
 const ratio=($('graph').clientWidth||1500)/($('graph').clientHeight||640);
 const width=Math.max(right-left,(bottom-top)*ratio);
 const height=Math.max(bottom-top,width/ratio);
 view={x:left,y:top-(height-(bottom-top))/2,w:width,h:height};
 applyView();
}
function lectureBounds(){return contentBounds([...bubbleScene.nodes.values()],{left:30,top:-90,right:Math.max(1670,timelineX(session?.durationMs||0)+150),bottom:730});}
function applyView(){const graph=$('graph');graph.setAttribute('viewBox',`${view.x} ${view.y} ${view.w} ${view.h}`);graph.classList.toggle('timeline-scrollable',!!session);{const scale=Math.min(graph.clientWidth/view.w,graph.clientHeight/view.h)||1;for(const text of graph.querySelectorAll('#axisLayer text'))text.setAttribute('font-size',Math.max(2,10/scale));}}
new ResizeObserver(()=>applyView()).observe($('graph'));
function zoom(factor,anchor=null){followLive=false;focusedConcept=null;clearTimeout(focusTimer);if(!session)return;if(workspaceMode==='bottle'){bubbleScene.zoomBottle(factor);return;}cancelAnimationFrame(cameraFrame);view=zoomCamera(view,factor,anchor||{x:view.x+view.w/2,y:view.y+view.h/2},lectureBounds());applyView();}
$('fitBtn').onclick=()=>{followLive=false;closeFocus();if(workspaceMode==='bottle'){bubbleScene.fitBottle();return;}fit(true);};$('zoomIn').onclick=()=>zoom(.8);$('zoomOut').onclick=()=>zoom(1.25);
$('learningStage').addEventListener('wheel',e=>{if(e.ctrlKey||!session)return;focusedConcept=null;clearTimeout(focusTimer);if(workspaceMode==='bottle'){if(!$('diagramPanel').hidden&&e.deltaY){e.preventDefault();hideDiagram();bubbleScene.zoomBottle(e.deltaY>0?1.1:.9);}return;}e.preventDefault();if(!$('diagramPanel').hidden)hideDiagram();if(e.deltaX||e.shiftKey){{const scale=$('graph').getScreenCTM()?.a||1;view=panCamera(view,-(e.deltaX||e.deltaY)/scale,0,lectureBounds());applyView();}}else if(e.deltaY){const p=new DOMPoint(e.clientX,e.clientY).matrixTransform($('graph').getScreenCTM().inverse());zoom(e.deltaY>0?1.1:.9,p);}},{passive:false});
let drag=null;$('graph').addEventListener('pointerdown',e=>{followLive=false;if(e.button!==0||e.target.closest('.node,.inside-child,.inside-pagination'))return;focusedConcept=null;clearTimeout(focusTimer);e.preventDefault();if(!session)return;cancelAnimationFrame(cameraFrame);drag={clientX:e.clientX,clientY:e.clientY,scale:$('graph').getScreenCTM().a,view:{...view}};$('graph').setPointerCapture(e.pointerId);});$('graph').addEventListener('pointermove',e=>{if(!drag)return;e.preventDefault();const delta=(e.clientX-drag.clientX)/drag.scale;view=panCamera(drag.view,delta,(e.clientY-drag.clientY)/drag.scale,lectureBounds());applyView();});$('graph').addEventListener('pointerup',()=>drag=null);$('graph').addEventListener('pointercancel',()=>drag=null);$('graph').addEventListener('lostpointercapture',()=>drag=null);$('graph').addEventListener('dragstart',e=>e.preventDefault());
function svg(tag,attrs={}){const e=document.createElementNS(NS,tag);for(const [k,v]of Object.entries(attrs))e.setAttribute(k,v);return e;}
function learningNodes(at=workspaceMode==='bottle'?Infinity:time){const nodes=applyEdits(projectKnowledge(graphAt(viewEvents(),at),session.segments,session.durationMs),session.edits||[],at/1000);if(densityPreview){const n=nodes.find(n=>n.id===densityPreview.id);if(n)n.importance=densityPreview.value;}return nodes;}
function render(animate=false){if(!session)return;const allGraph=graphAt(viewEvents(),workspaceMode==='bottle'?Infinity:time),graph={...allGraph,nodes:learningNodes(),totalConcepts:allGraph.nodes.length};
 const streaming=isLiveClass(session);
 document.documentElement.classList.toggle('classroom-live',streaming);
 studyTools?.sync(session,useSummary?'summary':'process',selected);
 $('playBtn').disabled=streaming;$('replayBtn').disabled=streaming;$('scrubber').disabled=streaming;
 const ended=!streaming&&recordingMode(session)==='live'&&bottleAllowed(session,time)&&!busy;$('bottleMode').disabled=streaming||busy||!bottleAllowed(session,time);document.querySelector('.learning-modes button[data-mode=lecture]').textContent=streaming?'课堂直播':'课堂回放';$('bottleMode').title=busy?'正在分析转录，请稍候':recordingMode(session)==='replay'?'随时查看完整回放的知识瓶':'直播结束后可进入知识瓶';
 bubbleScene.sync(graph,{animate,selected,reset:$('graph').classList.contains('seeking'),origin:{x:timelineX(time,session.durationMs),y:320},allGraph,durationMs:session.durationMs});
 if(ended&&session.summary&&!completionHandled){completionHandled=true;closeFocus(false);modeDOM('bottle');bubbleScene.enableBottle(fullKnowledgeGraph());}
 $('classMarker')?.setAttribute('transform',`translate(${timelineX(time,session.durationMs)},320)`);$('graphStats').textContent=`${graph.nodes.filter(n=>!n.parentId).length} 主概念 · ${graph.nodes.length} 个知识点`;$('emptyGraph').hidden=graph.nodes.length>0;if(!scrubbing){$('currentTime').textContent=formatTime(time);$('scrubber').value=time;}$('scrubber').style.setProperty('--progress',`${time/session.durationMs*100}%`);$('transcriptStatus').textContent=formatTime(time);$('playBtn').textContent=playing?'Ⅱ':'▶';$('playBtn').setAttribute('aria-label',playing?'暂停':'播放');$('liveDot').classList.toggle('playing',playing||(streaming&&session.liveStatus==='running'));$('stateLabel').textContent=classroomStatus(session,{playing,at:time});const next=playbackWindows().find(w=>w.endMs>time);$('nextUpdate').textContent=next?`下一批转录 ${formatTime(next.endMs)}`:'已到课堂结尾';$('eventMarks').innerHTML=[...new Set(session.events.map(e=>e.availableAtMs))].map(t=>`<i style="left:${t/session.durationMs*100}%"></i>`).join('');if(Math.floor(time/1000)!==transcriptStamp){transcriptStamp=Math.floor(time/1000);renderTranscript();}if(selected)renderDetails();renderedAt=time;
}
function renderTranscript(){const visible=session.segments.filter(s=>s.endMs<=time);$('transcriptList').innerHTML=visible.length?visible.slice(-8).map((s,i,a)=>`<div class="transcript-row${i===a.length-1?' active':''}" data-segment="${escape(s.id)}"><time>${formatTime(s.startMs)}</time>${session.desktopStreaming&&s.translation&&s.translation!==s.text?`<span><span data-original-language>${escape(s.text)}</span><small class="subtitle-translation">${escape(s.translation)}</small></span>`:`<span data-original-language>${escape(s.text)}</span>`}</div>`).join(''):'<p class="material-note">课堂开始后，已完成的讲解片段会显示在这里。</p>';if(session.desktopStreaming&&session.liveDraft){const draft=document.createElement('p');draft.className='material-note';draft.textContent=session.liveDraft;$('transcriptList').append(draft);}$('transcriptList').scrollTop=$('transcriptList').scrollHeight;}
let inspectorStamp='';
function renderDetails(){const nodes=learningNodes(),n=nodes.find(n=>n.id===selected);$('clearSelection').hidden=!n;$('reviewConceptBtn').hidden=!n||workspaceMode!=='bottle';if(n)$('reviewConceptBtn').textContent=bubbleScene.extracted.has(n.id)?'放回瓶子':'取出复习';$('openDiagramBtn').hidden=!n;$('bubbleActions').hidden=!n;$('undoBtn').disabled=!undoLastEdit(session.edits||[]).removed;if(!n){inspectorStamp='';$('detailTitle').textContent='知识详情';$('detailContent').innerHTML='<div class="detail-empty"><p>点选知识点</p></div>';return;}const stamp=JSON.stringify([session.id,n,session.slides.length,workspaceMode]);$('detailTitle').textContent=n.label;if(stamp!==inspectorStamp){inspectorStamp=stamp;$('detailContent').innerHTML=inspectorHTML(n,nodes,session.slides,workspaceMode==='bottle');}$('splitBtn').disabled=!n.occurrences.some(o=>o.keyExamples.length);}
function openReading(segmentId){const context=readingContext({...graphAt(viewEvents(),workspaceMode==='bottle'?Infinity:time),nodes:learningNodes()},selected,segmentId,session.segments,workspaceMode==='bottle'?session.durationMs:time);if(context)context.currentTimeMs=time;if(!context){toast('该片段在当前课堂进度中不可用');return;}const s=context.segment;modal(context.nodeLabel+' · 讲解原文',`<div class="original-reader"><div class="reading-time">${formatTime(s.startMs)} – ${formatTime(s.endMs)}<span>当前 ${formatTime(context.currentTimeMs)}</span></div><p data-original-language>${escape(s.text)}</p>${s.translation?'<h3>已有译文</h3><p>'+escape(s.translation)+'</p>':''}<div class="reading-actions"><button id="readJump" class="quiet">回放此段 ↗</button></div></div>`);$('readJump').onclick=()=>{$('modal').close();replaySegment(s.startMs);};}
$('detailContent').onclick=e=>{const node=e.target.closest('[data-node]'),read=e.target.closest('[data-read]'),jump=e.target.closest('[data-seek]');if(node)openFocus(node.dataset.node);if(read)openReading(read.dataset.read);if(jump)replaySegment(Number(jump.dataset.seek)*1000);};
$('reviewConceptBtn').onclick=()=>{if(!selected)return;closeFocus();if(bubbleScene.extracted.has(selected)){bubbleScene.returnSelected();bubbleScene.focusBottle(selected);}else bubbleScene.extractConcept(selected);renderDetails();focusedConcept={id:selected,mode:workspaceMode};revealCanvas();};
$('openDiagramBtn').onclick=()=>{if(selected){openConceptDiagram(selected);revealCanvas();}};
$('clearSelection').onclick=()=>{closeFocus();selected=null;renderDetails();render(false);};
function animateBatch(events){bubbleScene.transmit(events,150+time/60000*135);}
async function processWindow(w,animate){if(session.processed.includes(w.endMs))return;const controller=new AbortController();analysisRequest=controller;const timeout=setTimeout(()=>controller.abort(),95000);const currentEpoch=epoch;const started=performance.now();busy=true;render(false);try{let analysis;if(!w.segments.length)analysis={nodes:[],edges:[]};else if(session.mock)analysis=demoAnalysis(w,graphAt(session.events,Infinity).nodes);else{const context=session.segments.filter(s=>s.endMs<=w.startMs&&s.endMs>Math.max(0,w.startMs-session.windowMs));const response=await fetch('/api/analyze',{method:'POST',signal:controller.signal,headers:apiHeaders(),body:JSON.stringify({segments:w.segments,context,known:graphAt(session.events,Infinity).nodes.map(({id,label,aliases,parentId,level,explanation})=>({id,label,aliases,parentId,level,explanation:explanation?.slice(0,400)})),slides:session.slides.map(({number,text})=>({number,text:text.slice(0,1500)})),endMs:w.endMs})});const data=await response.json();if(!response.ok)throw new Error(data.error||'AI 分析失败');analysis=data;}if(currentEpoch!==epoch)return;const previous=session.events.length;const updatedEvents=applyAnalysis(session.events,analysis,session.segments,w.endMs);if(updatedEvents.length>20000||graphAt(updatedEvents,Infinity).nodes.length>500)throw Error('这堂课的知识点过多，请拆分转录后继续');session.events=updatedEvents;session.processed.push(w.endMs);session.metrics.push({endMs:w.endMs,latencyMs:Math.round(performance.now()-started),eventCount:session.events.length-previous});if(animate&&(playing||session.desktopStreaming)&&!document.hidden&&workspaceMode==='lecture'&&time>=w.endMs){render(true);animateBatch(session.events.slice(previous));}await save();}catch(e){if(currentEpoch===epoch&&controller.signal.reason!=='desktop-disconnected'){failedBatch={endMs:w.endMs,message:e.message};toast(e.message+'。播放会继续，暂停后再播放可重试。');}}finally{clearTimeout(timeout);if(analysisRequest===controller)analysisRequest=null;if(currentEpoch===epoch){busy=false;render(false);}}}
async function seek(target){
 if(!session||session.desktopStreaming)return;
 closeFocus(false);
 time=Math.max(0,Math.min(session.durationMs,target));
 last=performance.now();
 $('graph').classList.add('seeking');
 for(const el of $('nodesLayer').children){
  el.classList.remove('node-new');
  el.getAnimations().forEach(animation=>animation.cancel());
 }
 $('particlesLayer').replaceChildren();
 render(false);
 requestAnimationFrame(()=>requestAnimationFrame(()=>$('graph').classList.remove('seeking')));
 await save();
}
$('scrubber').oninput=()=>{scrubbing=true;$('currentTime').textContent=formatTime(Number($('scrubber').value));};
$('scrubber').onchange=()=>{scrubbing=false;void seek(Number($('scrubber').value));};
$('playBtn').onclick=()=>{
 if(focusStack.length)closeFocus(false);
 if(playing){tick(performance.now());playing=false;}
 else{
  if(time>=session.durationMs&&!failedBatch)time=0;
  failedBatch=null;
  playing=true;
  last=performance.now();
 }
 render(false);
};
$('replayBtn').onclick=()=>{if(busy)return;closeFocus(false);time=0;failedBatch=null;playing=true;last=performance.now();$('particlesLayer').replaceChildren();render(false);};
let windowCache=null;
function playbackWindows(){
 if(windowCache?.session!==session||windowCache.windowMs!==session.windowMs){
  windowCache={session,windowMs:session.windowMs,windows:makeWindows(session.segments,session.windowMs)};
 }
 return windowCache.windows;
}
function tick(now){
 const elapsed=Math.max(0,now-last);
 last=now;
 if(!playing||!session)return;

 const previous=time;
 time=Math.min(session.durationMs,time+elapsed*Number($('speedSelect').value));
 const windows=playbackWindows();
 const pending=session.sharedKnowledge?undefined:windows.find(w=>w.endMs<=time&&!session.processed.includes(w.endMs));
 if(pending&&!busy&&!failedBatch)void processWindow(pending,true);

 const crossed=session.events.filter(event=>event.availableAtMs>previous&&event.availableAtMs<=time);
 if(crossed.length&&!document.hidden&&workspaceMode==='lecture'){
  render(true);
  animateBatch(crossed);
 }
 if(time>=session.durationMs&&!busy&&(!pending||failedBatch)){
  playing=false;
  void save();
 }
 if(Math.abs(time-renderedAt)>120||!playing)render(false);
}



function cameraTo(target,animate=true){cancelAnimationFrame(cameraFrame);if(!animate||reduced){view={...target};applyView();return;}const start={...view},began=performance.now();const step=now=>{const t=Math.min(1,(now-began)/700),e=1-(1-t)**3;for(const key of ['x','y','w','h'])view[key]=start[key]+(target[key]-start[key])*e;applyView();if(t<1)cameraFrame=requestAnimationFrame(step);};cameraFrame=requestAnimationFrame(step);}
function openFocus(id){if(!session)return;const next=conceptActivation(focusedConcept,id,workspaceMode);if(next.action==='diagram'){openConceptDiagram(id);return;}hideDiagram();clearTimeout(focusTimer);cancelAnimationFrame(cameraFrame);selected=id;focusedConcept=next.focused;$('workspace').classList.remove('details-collapsed');$('detailsToggle').setAttribute('aria-expanded','true');render(false);focusConcept(id);}

function focusConcept(id){const appearance=bubbleScene.nodes.get(bubbleScene.focusAppearance);if(workspaceMode==='lecture'&&appearance?.data.sourceId===id){cameraTo(focusView([...bubbleScene.nodes.values()].filter(b=>b.data.stageEndMs===appearance.data.stageEndMs).map(b=>({x:b.anchorX,y:b.anchorY,radius:b.desiredR})),view));return;}if(workspaceMode==='bottle'){bubbleScene.focusBottle(id);return;}const nodes=learningNodes(),node=nodes.find(n=>n.id===id);if(!node)return;const ids=new Set([id,...nodes.filter(n=>n.parentId===id).map(n=>n.id)]),points=placedFocusPoints(nodes,lecturePositions(nodes,session.durationMs,1),bubbleScene.nodes).filter(n=>ids.has(n.id));cameraTo(focusView(points,view));}

function openConceptDiagram(id){if(!session||!learningNodes().some(n=>n.id===id))return;selected=id;focusedConcept={id,mode:workspaceMode};$('workspace').classList.remove('details-collapsed');$('detailsToggle').setAttribute('aria-expanded','true');render(false);openDiagram(id);}
function closeFocus(){focusedConcept=null;clearTimeout(focusTimer);hideDiagram();focusStack=[];focusFrame=null;overviewView=null;$('focusNavigation').hidden=true;bubbleScene.burst=false;bubbleScene.paintCards();}
$('focusBack').onclick=()=>closeFocus();
$('focusOverview').onclick=()=>closeFocus();
addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('modal').open&&!$('diagramPanel').hidden){e.preventDefault();hideDiagram();}});
$('reinflateBtn').onclick=async()=>{if(busy||!session)return;const batch=latestAnimationBatch(session.events,time,session.processed);if(!batch){toast('请先播放到有知识变化的结算批次');return;}const active=session,run=epoch;closeFocus();modeDOM('lecture');selected=null;time=batch.endMs-1;$('graph').classList.add('seeking');render(false);$('graph').classList.remove('seeking');const after=projectKnowledge(graphAt(session.events,batch.endMs),session.segments,session.durationMs),ids=new Set(batch.events.flatMap(e=>e.kind==='EDGE_CREATED'?[e.payload.sourceId,e.payload.targetId]:[e.payload.id]));for(const n of after)if(ids.has(n.id)&&n.parentId)ids.add(n.parentId);const points=placedFocusPoints(after,lecturePositions(after,session.durationMs,1),bubbleScene.nodes).filter(n=>ids.has(n.id));points.push({x:timelineX(batch.endMs,session.durationMs),y:320,radius:8});cancelAnimationFrame(cameraFrame);view=focusView(points,view)||view;applyView();await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));if(session!==active||epoch!==run)return;time=Math.max(time,batch.endMs);render(true);renderDetails();animateBatch(batch.events);save();};

function refreshStart(){$('startBtn').disabled=!stagedMd||parsingMd||parsingPpt;}
$('mdFile').onchange=async()=>{const file=$('mdFile').files[0];if(!file)return;const generation=fileEpoch,ticket=++mdTicket;parsingMd=true;stagedMd=null;refreshStart();const current=()=>generation===fileEpoch&&ticket===mdTicket;try{if(file.size>2000000)throw new Error('转录文件请控制在 2 MB 以内');const md=await file.text();if(!current())return;const parsed=parseTranscript(md);if(parsed.durationMs>43200000||parsed.segments.length>5000)throw Error('课堂最长12小时，最多5000段转录');stagedMd={name:file.name.replace(/\.(md|txt)$/i,''),text:md};$('mdName').textContent=`${file.name} · ${parsed.segments.length} 段`;$('mdZone').style.borderColor='#d5b85c';if(parsed.warnings.length)toast('部分转录缺少结束时间，已按相邻片段估算');}catch(e){if(current()){stagedMd=null;$('mdName').textContent='文件格式有误，请重新选择';toast(e.message);}}finally{if(current()){parsingMd=false;$('mdFile').value='';refreshStart();}}};
$('pptFile').onchange=async()=>{const file=$('pptFile').files[0];if(!file)return;const generation=fileEpoch,ticket=++pptTicket;parsingPpt=true;stagedSlides=[];stagedPptName='';refreshStart();const current=()=>generation===fileEpoch&&ticket===pptTicket;try{if(file.size>30000000)throw Error('课件请控制在30 MB以内');if(!/\.pptx$/i.test(file.name))throw new Error('请将 .ppt 另存为 .pptx');$('pptName').textContent='正在读取课件…';const buffer=await file.arrayBuffer();if(!current())return;const slides=await readPptx(buffer);if(!current())return;stagedSlides=slides;stagedPptName=file.name;$('pptName').textContent=`${file.name} · ${slides.length} 页`;}catch(e){if(current()){stagedSlides=[];stagedPptName='';$('pptName').textContent='课件未读入，可继续使用转录';toast(e.message);}}finally{if(current()){parsingPpt=false;$('pptFile').value='';refreshStart();}}};
$('startBtn').onclick=async()=>{if(!stagedMd||parsingMd||parsingPpt)return;if(!configured){showSettings();return;}const draft=stagedMd,s=makeSession(draft.name,draft.text,stagedSlides);s.pptName=stagedPptName;mount(s);playing=true;last=performance.now();save();render(false);};
$('demoBtn').onclick=()=>loadDemo();
$('newBtn').onclick=()=>{cancelPendingWork();closeFocus();epoch++;playing=false;busy=false;stagedMd=null;stagedSlides=[];stagedPptName='';$('mdName').textContent='选择转录文件';$('pptName').textContent='添加 PPTX';refreshStart();if(session)render(false);$('workspace').classList.remove('materials-collapsed');$('sidebarToggle').setAttribute('aria-expanded','true');$('sidebarToggle').setAttribute('aria-label','收起资料栏');toast('选择转录文件开始新课堂');$('mdZone').scrollIntoView({behavior:reduced?'instant':'smooth',block:'nearest'});};
function download(name,text,type='text/plain'){const a=document.createElement('a');const url=URL.createObjectURL(new Blob([text],{type}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$('sampleDownload').onclick=()=>download('AM-LINK-45分钟示例课堂.md',professorMd(),'text/markdown');
$('exportBtn').onclick=()=>{if(session)download(session.name+'.mlink.json',JSON.stringify({...session,time},null,2),'application/json');};
$('importFile').onchange=async()=>{const file=$('importFile').files[0];if(!file)return;const generation=fileEpoch,ticket=++importTicket;try{if(file.size>20000000)throw new Error('课堂记录请控制在20 MB以内');const text=await file.text();if(generation!==fileEpoch||ticket!==importTicket)return;const s=validateSession(JSON.parse(text));s.id=crypto.randomUUID();s.createdAt=Date.now();mount(s,s.time||0);await save();toast('记录已导入');}catch(e){if(generation===fileEpoch&&ticket===importTicket)toast('导入失败：'+e.message);}finally{if(ticket===importTicket)$('importFile').value='';}};
let historyDeleted=false;
async function writeRecord(record){if(!db)throw Error('浏览器存储不可用');await new Promise((resolve,reject)=>{const tx=db.transaction('experiments','readwrite');tx.objectStore('experiments').put(record);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});$('historyCount').textContent=(await savedSessions()).length;}
async function showHistory(){const all=await savedSessions(true),items=all.filter(s=>!!s.deletedAt===historyDeleted);modal('课堂记录',`<div class="history-tabs"><button data-history-tab="recent" aria-pressed="${!historyDeleted}">最近</button><button data-history-tab="deleted" aria-pressed="${historyDeleted}">已删除</button></div>`+(items.length?items.map(s=>`<div class="history-row">${historyDeleted?`<div class="history-open"><strong>${escape(s.name)}</strong></div>`:`<button class="history-open" data-open="${escape(s.id)}"><strong>${escape(s.name)}</strong><small>${new Date(s.createdAt).toLocaleString(getLanguage()==='en'?'en-US':'zh-CN')} · ${formatTime(s.time||0)} / ${formatTime(s.durationMs)}</small></button>`}<button class="history-delete" ${historyDeleted?'data-restore':'data-delete'}="${escape(s.id)}">${historyDeleted?'恢复':'删除'}</button></div>`).join(''):`<p class="modal-body">${historyDeleted?'没有已删除的记录':'暂无课堂记录'}</p>`));$('modalContent').onclick=async e=>{const tab=e.target.closest('[data-history-tab]'),open=e.target.closest('[data-open]'),del=e.target.closest('[data-delete]'),restore=e.target.closest('[data-restore]');if(tab){historyDeleted=tab.dataset.historyTab==='deleted';await showHistory();return;}if(open){const record=all.find(s=>s.id===open.dataset.open);try{const clean=validateSession(record);mount(clean,clean.time||0);$('modal').close();}catch(error){toast(error.message);}return;}if(del||restore){const record=all.find(s=>s.id===(del?.dataset.delete||restore?.dataset.restore));if(!record)return;const next={...record};if(restore)delete next.deletedAt;else next.deletedAt=Date.now();try{await writeRecord(next);if(session?.id===next.id){if(restore)delete session.deletedAt;else session.deletedAt=next.deletedAt;}toast(restore?'记录已恢复':'记录已移入已删除');await showHistory();}catch{toast('记录未保存，请重试');}}};}
$('historyBtn').onclick=async()=>{await save();historyDeleted=false;await showHistory();};
function updateAIStatus(){configured=!!session?.liveRoomCode||serverConfigured;$('aiStatus').textContent=session?.liveRoomCode?'课堂 AI 由教师管理':serverConfigured?'模型已连接':'请在教师端配置课堂 AI';$('aiDot').classList.toggle('ready',configured);}
function showSettings(){modal('语言设置',`<div class="modal-body settings-form"><label>界面语言<select id="languageSelect"><option value="zh">中文</option><option value="en">English</option></select></label><p class="data-note">课堂 AI 由教师统一配置，学生无需填写 API。</p><button id="saveSettingsBtn" class="primary">保存设置</button></div>`);$('languageSelect').value=getLanguage();$('languageSelect').onchange=()=>{setLanguage($('languageSelect').value);if(selected&&!$('diagramPanel').hidden)openDiagram(selected);};$('saveSettingsBtn').onclick=()=>$('modal').close();refreshLanguage();}
$('settingsBtn').onclick=showSettings;$('preferencesBtn').onclick=showSettings;
let desktopFeed=null;
const desktopPanel=$('desktopTranscriptPanel'),desktopButton=$('desktopTranscriptBtn'),desktopStatus=$('desktopTranscriptStatus'),desktopRetry=$('desktopAnalysisRetry');
desktopPanel.hidden=false;
function disconnectDesktop(message='已断开桌面同传'){
 const feed=desktopFeed;
 if(!feed)return;
 desktopFeed=null;
 clearTimeout(feed.timer);
 feed.controller.abort();
 if(feed.record&&feed.record===session){
  delete session.desktopStreaming;
  session.sourceMode='replay';
  analysisRequest?.abort('desktop-disconnected');
  void save();
 }
 desktopButton.textContent='接入 AM-LINK 实时转录';
 desktopRetry.hidden=true;
 desktopStatus.textContent=message;
 render(false);
}
async function drainDesktop(feed){
 if(feed.draining||feed.failed||desktopFeed!==feed||!feed.record||feed.record!==session)return;
 feed.draining=true;
 try{
  while(desktopFeed===feed){
   const next=makeWindows(session.segments,60000).find(w=>!session.processed.includes(w.endMs)&&(feed.finished||w.endMs%60000===0));
   if(!next){
    if(feed.finished)disconnectDesktop('桌面课堂已结束，记录可回放');
    return;
   }
   if(!configured){
    desktopStatus.textContent='字幕已接入；在设置中连接模型后可提取知识';
    desktopRetry.hidden=false;
    feed.failed=true;
    return;
   }
   await processWindow(next,true);
   if(desktopFeed!==feed)return;
   if(!session.processed.includes(next.endMs)){
    desktopStatus.textContent='字幕仍在接收。知识提取失败，可重试。';
    desktopRetry.hidden=false;
    feed.failed=true;
    return;
   }
  }
 }finally{feed.draining=false;}
}
async function pollDesktop(feed){
 if(desktopFeed!==feed)return;
 try{
  const endpoint='http://127.0.0.1:4173/api/amlink/transcript'+(feed.id?'?session='+encodeURIComponent(feed.id):'');
  const response=await fetch(endpoint,{
   cache:'no-store',credentials:'omit',targetAddressSpace:'loopback',
   headers:{'X-AMLink-Pairing':feed.pairing},
   signal:AbortSignal.any([feed.controller.signal,AbortSignal.timeout(6000)])
  }).catch(()=>{throw Error('请启动本机同传连接服务，并允许浏览器访问本机网络。');});
  const result=await response.json();
  if(!response.ok)throw Error(result.error||'无法连接桌面同传');
  if(desktopFeed!==feed)return;
  const current=result.transcript;
  if(!current||(!feed.id&&current.finished&&!feed.allowCompleted)){
   desktopStatus.textContent='请在 AM-LINK 桌面端开始课堂，正在等待…';
  }else{
   feed.id=current.id;
   feed.finished=current.finished;
   if(!feed.failed)desktopStatus.textContent=current.finished?'课堂已结束，正在结算剩余转录…':current.status==='paused'?'桌面课堂已暂停':'已连接 · '+current.name;
   if(current.segments.length){
    const duration=current.segments.at(-1).endMs;
    const first=!feed.record;
    if(first){
     const cache=(await savedSessions()).find(s=>s.id===current.id);
     if(desktopFeed!==feed)return;
     const valid=cache&&cache.segments.every((s,i)=>current.segments[i]?.id===s.id&&current.segments[i]?.endMs===s.endMs);
     feed.record={...(valid?cache:{}),version:1,id:current.id,name:current.name.slice(0,200)||'AM-LINK 课堂',createdAt:valid?cache.createdAt:Date.now(),segments:current.segments,durationMs:duration,windowMs:60000,slides:valid?cache.slides:stagedSlides,warnings:[],events:valid?cache.events:[],processed:valid?cache.processed:[],metrics:valid?cache.metrics:[],mock:false,sourceMode:'live',desktopStreaming:true};
     mount(feed.record,duration);
     $('modeBadge').textContent='AM-LINK 同传';
    }
    const changed=first||session.durationMs!==duration||session.segments.at(-1)?.translation!==current.segments.at(-1).translation;
    session.segments=current.segments;
    session.durationMs=duration;
    time=duration;
    $('scrubber').max=duration;
    $('lectureMeta').textContent=formatTime(duration)+' · '+current.segments.length+' 段转录';
    $('totalTime').textContent=formatTime(duration);
    if(changed){drawAxis();applyView();transcriptStamp=-1;render(false);void save();}
    void drainDesktop(feed);
   }else if(current.finished){disconnectDesktop('这堂课没有定稿字幕');return;}
  }
 }catch(e){
  if(desktopFeed!==feed)return;
  desktopStatus.textContent=e.message;
  if(!feed.id){disconnectDesktop(e.message);return;}
 }
 if(desktopFeed===feed&&(!feed.finished||!feed.record))feed.timer=setTimeout(()=>pollDesktop(feed),1000);
}
desktopButton.onclick=()=>{
 if(desktopFeed){disconnectDesktop();return;}
 const pairing=$('desktopPairing').value.trim();
 if(!/^[a-f0-9]{32}$/.test(pairing)){desktopStatus.textContent='请输入本机同传连接服务显示的配对码';return;}
 $('desktopPairing').value='';
 desktopFeed={controller:new AbortController(),pairing,allowCompleted:$('desktopUseLast').checked};
 desktopButton.textContent='断开桌面同传';
 desktopStatus.textContent='正在查找桌面课堂…';
 void pollDesktop(desktopFeed);
};
desktopRetry.onclick=async()=>{
 const feed=desktopFeed;
 if(!feed)return;
 updateAIStatus();
 if(desktopFeed!==feed)return;
 feed.failed=false;
 desktopRetry.hidden=true;
 void drainDesktop(feed);
};
try{db=await storage();const records=await savedSessions();for(const record of records)personalRecords.set(record.id,record);$('historyCount').textContent=records.length;}catch{toast('浏览器存储不可用，请用导出实验保存结果');}
try{const data=await fetch('/api/status',{signal:AbortSignal.timeout(5000)}).then(r=>r.json());serverConfigured=data.configured;updateAIStatus();}catch{$('aiStatus').textContent='连接失败';}
let restored=false;try{const id=localStorage.getItem('amlink-last-record'),previous=(await savedSessions()).find(s=>s.id===id&&!s.mock);if(previous){const clean=validateSession(previous);mount(clean,clean.time||0);restored=true;toast('已恢复上次课堂');}}catch{}if(!restored&&!/^\d{6}$/.test(new URLSearchParams(location.search).get("room")||""))loadDemo();setInterval(()=>tick(performance.now()),100);
addEventListener('visibilitychange',()=>{tick(performance.now());if(document.hidden)void save();});

$('sidebarToggle').onclick=()=>{const closed=$('workspace').classList.toggle('materials-collapsed');$('sidebarToggle').setAttribute('aria-expanded',String(!closed));$('sidebarToggle').setAttribute('aria-label',closed?'展开资料栏':'收起资料栏');};
$('detailsToggle').onclick=()=>{const closed=$('workspace').classList.toggle('details-collapsed');$('detailsToggle').setAttribute('aria-expanded',String(!closed));};
$('transcriptToggle').onclick=()=>{const closed=document.querySelector('.transcript-panel').classList.toggle('collapsed');$('transcriptToggle').setAttribute('aria-expanded',String(!closed));$('transcriptToggle').setAttribute('aria-label',closed?'展开转录':'收起转录');$('transcriptToggle').textContent=closed?'⌃':'⌄';};
addEventListener('click',e=>{for(const menu of document.querySelectorAll('.header-menu')){if(!menu.contains(e.target))menu.open=false;else if(e.target.closest('.menu-content button,.menu-content label'))setTimeout(()=>menu.open=false,0);}});

for(const label of document.querySelectorAll('.file-picker,.import-label'))label.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();label.querySelector('input[type=file]').click();}});

initSelects();initLanguage();

function modeDOM(mode){workspaceMode=mode;$('learningStage').dataset.mode=mode;$('carryControls').hidden=mode!=='bottle';for(const b of document.querySelectorAll('.learning-modes button[data-mode]'))b.setAttribute('aria-pressed',String(b.dataset.mode===mode));bubbleScene.setMode(mode);}
async function setWorkspaceMode(mode){
 if(!session)return;
 if(mode==='bottle'&&(session.desktopStreaming||!bottleAllowed(session,time))){toast('直播结束后才会生成知识瓶');return;}
 closeFocus();
 modeDOM(mode);
 if(mode==='bottle')bubbleScene.enableBottle(fullKnowledgeGraph());
 else if(!learningNodes().some(n=>n.id===selected))selected=null;
 render(false);
 renderDetails();
}
for(const button of document.querySelectorAll('.learning-modes button[data-mode]'))button.onclick=()=>setWorkspaceMode(button.dataset.mode);
$('gravityWindow').oninput=()=>{bubbleScene.gravity=Number($('gravityWindow').value);$('gravityValue').textContent=`${Number($('gravityWindow').value)/60} 分钟内`;};

$('detailContent').addEventListener('input',e=>{if(e.target.id!=='importanceInput'||!selected)return;densityPreview={id:selected,value:Number(e.target.value)};$('importanceValue').textContent=Math.round(Number(e.target.value)*100)+'%';const graph=graphAt(session.events,workspaceMode==='bottle'?Infinity:time);bubbleScene.sync({...graph,nodes:learningNodes()},{selected,durationMs:session.durationMs});});
$('detailContent').addEventListener('change',e=>{if(e.target.id==='importanceInput'){session.edits??=[];session.edits.push({timestamp:time/1000,type:'DENSITY_OVERRIDE',targetNodeId:selected,value:Number(e.target.value)});densityPreview=null;save();showUndoToast('已调整重要程度');}});
$('splitBtn').onclick=()=>{const n=learningNodes().find(n=>n.id===selected),detail=n?.occurrences.flatMap(o=>o.keyExamples)[0];if(!detail)return;session.edits??=[];if(session.edits.some(e=>e.type==='SPLIT_SATELLITE'&&e.targetNodeId===selected&&e.detail===detail)){toast('这条例子已经分裂为卫星概念');return;}session.edits.push({timestamp:time/1000,type:'SPLIT_SATELLITE',targetNodeId:selected,detail,id:'split-'+crypto.randomUUID(),payloadSummary:detail});render(true);save();showUndoToast('已分裂知识点');$('bubbleActions').open=false;};
$('mergeBtn').onclick=()=>{$('bubbleActions').open=false;const n=learningNodes().find(n=>n.id===selected);if(!n)return;modal('同义概念融合',`<div class="modal-body"><p>把重复或同义的泡泡拖到一起，即可合并课堂出处。不同概念不会融合。</p><p>当前示例没有重复概念，可建立一个标记为演示的同义副本来试一试。</p><button id="createSynonym" class="primary">建立同义演示副本</button></div>`);$('createSynonym').onclick=()=>{session.edits??=[];if(learningNodes().some(x=>x.demoDuplicate&&x.label===n.label)){toast('画布中已有这个概念的同义演示副本');$('modal').close();return;}session.edits.push({timestamp:time/1000,type:'CREATE_SYNONYM_DEMO',targetNodeId:n.id,id:'synonym-'+crypto.randomUUID(),payloadSummary:'用户创建的同义融合演示副本'});$('modal').close();render(true);save();showUndoToast('已建立同义演示副本，可拖到原泡泡上融合');};};
bubbleScene.onMerge=(a,b)=>bubbleScene.beginMerge(a,b,()=>{session.edits??=[];session.edits.push({timestamp:time/1000,type:'MERGE_NODES',targetNodeId:a,secondaryNodeId:b,payloadSummary:'同义概念融合'});selected=b;render(true);save();showUndoToast('已融合重复概念，课堂出处保留');});
bubbleScene.onMinimap=point=>{followLive=false;cancelAnimationFrame(cameraFrame);const b=bubbleScene.miniBounds||lectureBounds();view=clampCamera({...view,x:point.worldX-view.w/2,y:point.worldY-view.h/2},b);applyView();};
bubbleScene.onExtract=group=>{$('bottleStatus').textContent=`已取出 ${bubbleScene.extracted.size} 个概念 · 本次 ${group.length} 个`;};
bubbleScene.onReturn=()=>{$('bottleStatus').textContent=bubbleScene.extracted.size?`复习台上还有 ${bubbleScene.extracted.size} 个概念`:'已全部放回知识瓶';};
bubbleScene.onError=message=>{$('bottleStatus').textContent=message;};
$('extractAll').onclick=()=>{closeFocus(false);bubbleScene.extractAll();};
$('returnAll').onclick=()=>{closeFocus(false);bubbleScene.returnNodes();};$('returnGroup').onclick=()=>{closeFocus(false);bubbleScene.returnSelected();};
$('sidebarToggle').setAttribute('aria-expanded','false');$('sidebarToggle').setAttribute('aria-label','展开资料栏');

function fullKnowledgeGraph(){const graph=graphAt(viewEvents(),Infinity);return {...graph,nodes:learningNodes(Infinity)};}
async function replaySegment(at){if(session?.desktopStreaming)return;const active=session,run=epoch;closeFocus(false);modeDOM('lecture');await seek(at);if(session===active&&epoch===run&&!busy){playing=true;last=performance.now();render(false);}}
function undoChange(){if(!session)return;const result=undoLastEdit(session.edits||[]);if(!result.removed)return;session.edits=result.edits;densityPreview=null;const nodes=learningNodes();if(!nodes.some(n=>n.id===selected))selected=result.removed.targetNodeId;render(false);renderDetails();save();hideDiagram();toast('已撤销上次编辑');}
function showUndoToast(message){toast(message);const button=document.createElement('button');button.textContent='撤销';button.className='toast-undo';button.onclick=undoChange;$('toast').append(button);}
$('undoBtn').onclick=undoChange;

function cancelGesture(){drag=null;focusedConcept=null;cancelAnimationFrame(cameraFrame);bubbleScene.cancelDrag();}
attachPinch($('graph'),{getView:()=>view,setView:next=>{view=clampCamera(next,lectureBounds());applyView();},onStart:cancelGesture,max:30000,vertical:true});
attachPinch($('bottleGraph'),{getView:()=>{const v=$('bottleGraph').viewBox.baseVal;return {x:v.x,y:v.y,w:v.width,h:v.height};},setView:v=>bubbleScene.setBottleView(v),onStart:cancelGesture,max:()=>bubbleScene.bottleWidth,vertical:true});

function revealCanvas(){if(matchMedia('(max-width:700px)').matches)$('learningStage').scrollIntoView({behavior:reduced?'instant':'smooth',block:'center'});}


let liveMountedRoom=null;
window.addEventListener('amlink:live-leave',()=>{
 if(!liveMountedRoom||!session)return;
 liveMountedRoom=null;
 delete session.desktopStreaming;
 session.sourceMode='replay';
 render(false);
});
window.addEventListener('amlink:live',event=>{
 const snapshot=event.detail;
 const segments=snapshot.segments.slice().sort((a,b)=>a.startMs-b.startMs);
 const duration=Math.max(1,snapshot.elapsedMs,...segments.map(s=>s.endMs));
 const ended=snapshot.isLectureEnded===true;
 const sameLiveRoom=session?.liveRoomCode===snapshot.roomCode;
 const previousCount=sameLiveRoom?session.segments.length:0;
 const draftChanged=snapshot.draft!==session?.liveDraft;
 const processed=[...new Set(snapshot.settledBatches.filter(b=>b?.settled).map(b=>b.endMs))];
 const wasEnded=session?.liveRoomCode===snapshot.roomCode&&session.liveEnded===true;
 if(liveMountedRoom!==snapshot.roomCode||session?.liveRoomCode!==snapshot.roomCode){
  liveMountedRoom=snapshot.roomCode;
  const recordId='live-'+(snapshot.roomId||snapshot.roomCode),personal=session?.id===recordId?session:personalRecords.get(recordId);
  mount({...personal,id:recordId,name:snapshot.name,createdAt:snapshot.startTimeUnix,
   segments,slides:(snapshot.slides||[]).map(slide=>({...slide,text:slide.title||''})),pptName:'',warnings:[],windowMs:60000,durationMs:duration,
   events:[...snapshot.events],processed,metrics:personal?.metrics||[],version:1,mock:false,sourceMode:'live',desktopStreaming:true,liveRoomCode:snapshot.roomCode,sharedKnowledge:true},duration);
  $('modeBadge').textContent='实时课堂';
 updateAIStatus();
 fit();
 if(document.querySelector('.transcript-panel').classList.contains('collapsed'))$('transcriptToggle').click();
 }
 if(!ended&&wasEnded){useSummary=false;completionHandled=false;bubbleScene.disableBottle();modeDOM('lecture');}
 const changed=duration!==session.durationMs;
 const newEvents=snapshot.events.length>session.events.length;
 const newBatches=processed.length!==session.processed.length;
 const previousEventCount=session.events.length;
 Object.assign(session,{segments,durationMs:duration,events:[...snapshot.events],processed,desktopStreaming:!ended,liveEnded:ended,liveStatus:snapshot.status,liveDraft:snapshot.draft,slides:snapshot.slides||session.slides,knowledgeDone:snapshot.knowledgeDone});
 if(!wasEnded)time=duration;
 if(sameLiveRoom&&!ended&&snapshot.status==='running'&&(segments.length>previousCount||draftChanged))bubbleScene.collectTranscript(duration);
 if(!ended&&followLive&&timelineX(duration,session.durationMs)>view.x+view.w*.8){view.x=timelineX(duration,session.durationMs)-view.w*.72;applyView();}
 $('scrubber').max=duration;
 $('totalTime').textContent=formatTime(duration);
 $('lectureMeta').textContent=formatTime(duration)+' · '+segments.length+' 段转录';
 if(changed){drawAxis();applyView();}
 transcriptStamp=-1;
 if(snapshot.summary&&snapshot.summary.revision!==session.summary?.revision){applyCourseSummary(snapshot.summary);}
 render(newEvents&&!ended);
 const latestStage=snapshot.settledBatches.findLast(batch=>batch.stage);
 if(!ended&&followLive&&latestStage&&session.lastStageShown!==latestStage.endMs){
  session.lastStageShown=latestStage.endMs;
  const ids=new Set(latestStage.events.filter(e=>e.kind!=='EDGE_CREATED').map(e=>e.payload.id));
  const stagedPoints=lecturePositions(learningNodes(),session.durationMs),currentStage=stagedPoints.filter(n=>n.stageEndMs===latestStage.endMs);
  const points=currentStage.length?currentStage:stagedPoints.filter(n=>ids.has(n.id));
  if(points.length){const p=points[0];points.push({x:timelineX(time),y:320,radius:12});view=fitCamera(contentBounds(points,{left:p.x,top:p.y,right:p.x,bottom:p.y},70),($('graph').clientWidth||1500)/($('graph').clientHeight||640));applyView();}
 }
 if(newEvents&&!ended)animateBatch(snapshot.events.slice(previousEventCount));
 if(ended&&segments.length&&(!wasEnded||newEvents||newBatches))void save();
});

function publishKnowledgeSettings(){
 window.dispatchEvent(new CustomEvent('amlink:knowledge-settings',{detail:apiCredentials||serverConfigured?apiHeaders():null}));
}
window.addEventListener('amlink:knowledge-settings-request',publishKnowledgeSettings);

document.documentElement.dataset.amlinkReady='true';
window.dispatchEvent(new Event('amlink:ready'));

function applyCourseSummary(summary){
 if(!summary||!Array.isArray(summary.events)||!session)return;
 session.summary=summary;
 useSummary=true;
 selected=null;
 inspectorStamp='';
 bubbleScene.disableBottle();
 modeDOM('bottle');
 bubbleScene.enableBottle(fullKnowledgeGraph());
 render(false);
 renderDetails();
 void save();
}
studyTools=installStudyTools({
 getHeaders:apiHeaders,
 getLanguage,
 getContext({nodeId,selection}={}){
  if(!session)return null;
  const node=learningNodes().find(node=>node.id===(nodeId||selected));
  const endMs=workspaceMode==='bottle'?session.durationMs:time;
  return {session,nodeId:node?.id,selection:selection||node?.label||'',endMs,
   segments:session.segments.filter(segment=>segment.endMs<=endMs)};
 },
 onSummary:applyCourseSummary,
 onViewChange(mode){
  useSummary=mode==='summary'&&!!session.summary;
  selected=null;
  bubbleScene.disableBottle();
  modeDOM(useSummary?'bottle':'lecture');
  if(useSummary)bubbleScene.enableBottle(fullKnowledgeGraph());
  else fit();
  render(false);renderDetails();
 },
 onReadSource(source){
  modal('课堂原文 · '+formatTime(source.startMs),
   '<div class="original-reader"><p data-original-language>'+escape(source.quote)+'</p><small>'+formatTime(source.startMs)+' – '+formatTime(source.endMs)+'</small></div>');
 }
});
render(false);
