import {contentBounds,clampCamera,fitCamera,zoomCamera,minimapModel} from './camera.mjs';
import {paintBubbleLabel} from '/interaction-model.mjs';
import {semanticExpansion,pressureCells} from '/bubble-usability.mjs';
import {addShell,paintShell,bubbleDefinitions,membrane} from '/bubble-skin.mjs';
import {creationOrder,constrainSatellite,birthPose,reviewLayout,filmNeck,similarTimeColor,seedOf} from '/scene-layout.mjs';
import {stepBodies} from '/physics.mjs';
import {timelineX} from '/knowledge-view.mjs';
import {lecturePositions,lecturePresentation,bottleSections,reviewFollowers,synonymous} from '/learning-model.mjs';
const NS='http://www.w3.org/2000/svg';
const svg=(tag,attrs={})=>{const e=document.createElementNS(NS,tag);for(const [k,v]of Object.entries(attrs))e.setAttribute(k,v);return e;};
const point=(root,e)=>{const p=new DOMPoint(e.clientX,e.clientY);return p.matrixTransform(root.getScreenCTM().inverse());};
const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function labelLines(label){if(/^[\x00-\x7F]+$/.test(label)){const words=label.split(' '),lines=[''];for(const word of words){const last=lines.length-1;if(lines[last]&&(lines[last]+' '+word).length>18)lines.push(word);else lines[last]+=(lines[last]?' ':'')+word;}return lines;}if(label.length<=6)return [label];const cut=label.includes('与')?label.indexOf('与')+1:Math.ceil(label.length/2);return [label.slice(0,cut),label.slice(cut)];}

// One renderer for the external hierarchy, plus a separate bottle physics space.
// Camera operations remain owned by app.mjs; all explicit drag motion is simulated
// even when the OS asks to reduce ambient motion.
export class LearningScene{
 constructor(root,onSelect,reduced=false){
  this.root=root;this.onSelect=onSelect;this.reduced=reduced;this.nodes=new Map();this.bottle=new Map();this.mode='lecture';this.selected=null;this.expanded=null;this.layoutCache=null;this.rawParticles=[];this.range=[0,Infinity];this.gravity=180;this.extracted=new Set();this.groups=[];this.flows=[];this.bridgeBirth=new Map();this.burst=false;this.last=performance.now();this.duration=2700000;this.bottleReady=false;this.clipSequence=0;this.expansion=0;this.bottleLeft=0;this.bottleRight=1200;this.bottleBottom=1040;this.bottleWidth=1200;this.bottleHeight=1120;
  root.querySelector('defs').insertAdjacentHTML('beforeend',bubbleDefinitions+'<filter id="clusterGoo" x="-25%" y="-25%" width="150%" height="150%"><feGaussianBlur in="SourceGraphic" stdDeviation="2.1" result="soft"/><feColorMatrix in="soft" type="matrix" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 18 -8"/></filter>');this.layer=root.querySelector('#nodesLayer');this.edges=root.querySelector('#edgesLayer');this.particles=root.querySelector('#particlesLayer');this.cards=svg('g',{class:'burst-cards'});root.append(this.cards);this.cellFilm=svg('g',{'pointer-events':'none',class:'cluster-film'});this.layer.before(this.cellFilm);this.cellFaces=svg('g',{'pointer-events':'none',class:'cell-interfaces'});this.layer.after(this.cellFaces);this.cellClips=svg('g');root.querySelector('defs').append(this.cellClips);
  this.mini=document.getElementById('minimap');this.mini.innerHTML='<rect width="200" height="140" rx="10" fill="#10151a"/><text x="10" y="14" fill="#bfc7bb" font-size="9">全课概览</text><g class="mini-edges"></g><g class="mini-nodes"></g><rect class="mini-camera" y="0" height="140" fill="#d5b85c" fill-opacity=".1" stroke="#d5b85c" rx="3"/>';
  const jump=e=>{e.preventDefault();const p=point(this.mini,e);this.miniMapModel&&this.onMinimap?.({worldX:this.miniMapModel.bounds.left+(p.x-this.miniMapModel.ox)/this.miniMapModel.scale,worldY:this.miniMapModel.bounds.top+(p.y-this.miniMapModel.oy)/this.miniMapModel.scale});};this.mini.onpointerdown=e=>{this.mini.setPointerCapture(e.pointerId);this.miniDragging=true;jump(e);};this.mini.onpointermove=e=>{if(this.miniDragging)jump(e);};this.mini.onpointerup=this.mini.onpointercancel=()=>this.miniDragging=false;
  this.bottleRoot=document.getElementById('bottleGraph');this.bottleRoot.innerHTML=`<defs><linearGradient id="bottleWater" x2="0" y2="1"><stop stop-color="#12383c" stop-opacity=".45"/><stop offset="1" stop-color="#101c32" stop-opacity=".75"/></linearGradient><linearGradient id="glassRim"><stop stop-color="#91cfd4" stop-opacity=".8"/><stop offset=".5" stop-color="#d8ffff" stop-opacity=".1"/><stop offset="1" stop-color="#91cfd4" stop-opacity=".65"/></linearGradient></defs><g class="bottle-glass"><path class="bottle-shell" d="M182 63 L182 107 Q50 125 50 207 L50 1058 Q50 1090 82 1090 L518 1090 Q550 1090 550 1058 L550 207 Q550 125 418 107 L418 63 Z" fill="url(#bottleWater)" stroke="url(#glassRim)" stroke-width="4"/><path d="M175 63H425 M175 73H425" stroke="#c5ece9" stroke-opacity=".7" stroke-width="4"/><path class="water-line" d="M53 180 Q200 168 300 180 T547 180" fill="none" stroke="#76becb" stroke-width="2"/><path class="bottle-highlight" d="M65 223 V1020" stroke="#c4eff5" opacity=".12" stroke-width="6" stroke-linecap="round"/><text x="300" y="40" text-anchor="middle" class="bottle-title">知识瓶</text><g class="depth-labels"><text x="68" y="158">浮层 · 补充</text><text x="68" y="605">中层</text><text x="68" y="1068">沉层 · 核心</text></g></g><path d="M600 75V1090" stroke="#30332c" stroke-dasharray="4 9"/><text x="900" y="45" text-anchor="middle" class="bottle-title">瓶外复习台</text><text class="workbench-hint" x="900" y="90" text-anchor="middle">把概念拖到这里展开复习</text><g class="review-edges"></g><g class="gravity-tendrils"></g><g class="bottle-nodes"></g><g class="review-nodes"></g>`;
  this.bottleRoot.querySelector('defs').insertAdjacentHTML('beforeend',bubbleDefinitions.replaceAll('id="soap','id="bottleSoap'));this.birthLayer=svg('g',{'pointer-events':'none',class:'cell-births'});this.layer.before(this.birthLayer);this.films=svg('g',{'pointer-events':'none',class:'review-films'});this.bottleRoot.querySelector('.review-edges').before(this.films);this.bottleNodes=this.bottleRoot.querySelector('.bottle-nodes');this.reviewNodes=this.bottleRoot.querySelector('.review-nodes');this.reviewEdges=this.bottleRoot.querySelector('.review-edges');this.tendrils=this.bottleRoot.querySelector('.gravity-tendrils');
  this.lectureMask=this.createEdgeMask(root,'lecture-edge-mask');this.edges.setAttribute('mask','url(#lecture-edge-mask)');this.reviewMask=this.createEdgeMask(this.bottleRoot,'review-edge-mask');this.reviewEdges.setAttribute('mask','url(#review-edge-mask)');
  this.bottleRoot.onwheel=e=>{if(e.ctrlKey)return;e.preventDefault();this.onManualMove?.();this.zoomBottle(e.deltaY>0?1.1:.9);};this.bottleRoot.onpointerdown=e=>{if(e.button!==0||e.target.closest('.learning-node'))return;const v=this.bottleRoot.viewBox.baseVal;e.preventDefault();this.onManualMove?.();this.bottlePan={x:e.clientX,y:e.clientY,scale:this.bottleRoot.getScreenCTM().a,view:{x:v.x,y:v.y,w:v.width,h:v.height}};this.bottleRoot.setPointerCapture(e.pointerId);};this.bottleRoot.onpointermove=e=>{if(!this.bottlePan)return;const p=this.bottlePan,v=p.view;this.setBottleView({...v,x:v.x-(e.clientX-p.x)/p.scale,y:v.y-(e.clientY-p.y)/p.scale});};this.bottleRoot.onpointerup=this.bottleRoot.onpointercancel=()=>this.bottlePan=null;
  this.reviewCards=svg('g',{'pointer-events':'none',class:'review-topic-cards'});this.reviewEdges.before(this.reviewCards);
  this.reviewTopicSelect=document.createElement('select');this.reviewTopicSelect.id='reviewTopicSelect';this.reviewTopicSelect.setAttribute('data-native','');this.reviewTopicSelect.setAttribute('aria-label','复习主题');this.reviewTopicSelect.hidden=true;document.getElementById('extractAll').before(this.reviewTopicSelect);this.reviewTopicSelect.onchange=()=>this.focusReviewTopic(this.reviewTopicSelect.value);
  this.sectionLabels=svg('g',{'pointer-events':'none'});this.bottleNodes.before(this.sectionLabels);
  this.topicSelect=document.createElement('select');this.topicSelect.hidden=true;this.topicSelect.dataset.native='true';this.topicSelect.setAttribute('aria-label','瓶内主题');
  this.topicSelect.onchange=()=>{const section=this.bottleTopics?.find(item=>item.id===this.topicSelect.value);if(section)this.centerBottle(section.x,310,760);};
  document.getElementById('carryControls').append(this.topicSelect);
  this.frame=this.frame.bind(this);this.raf=requestAnimationFrame(this.frame);
 }
 cancelDrag(){if(this.drag){this.drag.b.pinned=false;this.drag=null;}this.bottlePan=null;}
 eligibleFollowers(id){return reviewFollowers([...this.bottle.values()].filter(b=>!this.extracted.has(b.id)).map(b=>b.data),id,this.gravity);}
 extractConcept(id,followers=null){const b=this.bottle.get(id);if(!b||this.extracted.has(id))return;this.extractNodes([id,...(followers||this.eligibleFollowers(id))]);}
 extractAll(){this.extractNodes([...this.bottle.keys()]);}
 extractNodes(ids){
  const group=[...new Set(ids)].filter(id=>this.bottle.has(id)&&!this.extracted.has(id));if(!group.length)return;
  for(const id of group){this.extracted.add(id);const b=this.bottle.get(id);b.reviewManual=null;b.data.status='EXTRACTED_REVIEW';this.reviewNodes.append(b.el);}
  this.groups.push(group);this.relayoutBottle(false);
  // Position new nodes at their final workbench anchors before fitting the camera.
  for(const b of this.bottle.values())if(this.extracted.has(b.id)){b.x=b.anchorX;b.y=b.anchorY;b.vx=b.vy=0;b.enterAt=0;}
  this.fitReview(group.length===this.extracted.size?[]:group);this.onExtract?.(group);
 }
 bottleBounds(){return {left:this.bottleLeft,top:0,right:this.bottleRight,bottom:this.bottleHeight};}
 bottleRatio(){return (this.bottleRoot.clientWidth||1200)/(this.bottleRoot.clientHeight||1120);}
 focusReviewTopic(id){const card=this.reviewTopicCards?.find(c=>c.id===id);if(!card)return;this.reviewTopicSelect.value=id;this.setBottleView(fitCamera({left:card.x-35,top:card.y-35,right:card.x+card.width+35,bottom:card.y+card.height+35},this.bottleRatio()));}
 fitReview(ids=[]){const b=ids.map(id=>this.bottle.get(id)).find(Boolean);const card=this.reviewTopicCards?.find(c=>c.id===b?.reviewTopic)||this.reviewTopicCards?.[0];if(card)this.focusReviewTopic(card.id);else this.fitBottle();}
 createEdgeMask(root,id){const mask=svg('mask',{id,maskUnits:'userSpaceOnUse',x:-10000,y:-10000,width:30000,height:30000});mask.append(svg('rect',{x:-10000,y:-10000,width:30000,height:30000,fill:'white'}),svg('g'));root.querySelector('defs').append(mask);return mask.lastElementChild;}
 setBottleView(v){const next=clampCamera(v,this.bottleBounds());this.bottleRoot.setAttribute('viewBox',[next.x,next.y,next.w,next.h].join(' '));}
 centerBottle(x,y,width){const w=width,h=w/this.bottleRatio();this.setBottleView({x:x-w/2,y:y-h/2,w,h});}
 focusBottle(id){const b=this.bottle.get(id);if(b)this.centerBottle(b.anchorX??b.x,b.anchorY??b.y,Math.max(400,b.r*7));}
 zoomBottle(factor){const v=this.bottleRoot.viewBox.baseVal;this.setBottleView(zoomCamera({x:v.x,y:v.y,w:v.width,h:v.height},factor,{x:v.x+v.width/2,y:v.y+v.height/2},this.bottleBounds(),340));}
 fitBottle(){this.setBottleView(fitCamera({...this.bottleBounds(),right:this.extracted.size?this.bottleRight:Math.min(650,this.bottleRight)},this.bottleRatio()));}
 paintEdgeMask(group,bodies){group.replaceChildren(...bodies.map(b=>svg('circle',{cx:b.x,cy:b.y,r:b.r+9,fill:'black'})));}
 clear(){this.drag=null;this.disableBottle();this.fitBottle();this.nodes.clear();this.bottle.clear();this.extracted.clear();this.groups=[];this.flows=[];this.rawParticles=[];this.layoutCache=null;this.bridgeBirth.clear();this.layer.replaceChildren();this.edges.replaceChildren();this.particles.replaceChildren();this.bottleNodes.replaceChildren();this.reviewNodes.replaceChildren();this.cards.replaceChildren();this.birthLayer.replaceChildren();this.cellFilm.replaceChildren();this.cellFaces.replaceChildren();this.cellClips.replaceChildren();this.selected=null;this.expanded=null;this.merging=null;}
 pauseInterior(){}
 hideFocus(){this.expanded=null;this.mini.setAttribute('hidden','');this.layoutLecture();}
 showFocus(){return null;}
 setMode(mode){if(this.mode===mode)return;this.mode=mode;if(mode==='bottle'&&this.bottleReady)this.relayoutBottle(true);}
 enableBottle(graph){if(this.bottleReady)return;this.bottleReady=true;this.sync(graph||{nodes:this.data||[],edges:this.edgeData||[]},{selected:this.selected,durationMs:this.duration});this.relayoutBottle(true);this.fitBottle();}
 disableBottle(){this.bottleReady=false;this.mode='lecture';this.bottle.clear();this.extracted.clear();this.groups=[];this.bottleLeft=0;this.bottleRight=1200;this.bottleBottom=1040;this.bottleWidth=1200;this.bottleHeight=1120;this.bottleNodes.replaceChildren();this.reviewNodes.replaceChildren();this.reviewEdges.replaceChildren();this.films.replaceChildren();this.tendrils.replaceChildren();this.reviewCards?.replaceChildren();if(this.reviewTopicSelect)this.reviewTopicSelect.hidden=true;}
 isExpanded(){return semanticExpansion(this.root.viewBox.baseVal.width);}
 focusCluster(id){this.expanded=id;this.burst=false;this.layoutLecture();const b=this.nodes.get(id);if(!b)return null;const children=this.data.filter(n=>n.parentId===id),r=Math.max(155,b.r+Math.max(0,...children.map(n=>n.radius))*2+65);return {x:b.x-r-70,y:b.y-r-45,w:r*2+140,h:r*2+90};}
 setRange(a,b){this.range=[a,b];this.relayoutBottle(false);}
 matches(n){return n.occurrences.some(o=>o.startTime<=this.range[1]&&o.endTime>=this.range[0]);}
 expand(id){this.expanded=id;this.burst=false;this.layoutLecture();}
 sync(graph,{selected,durationMs,animate,reset,origin}={}){
  if(this.mode==='lecture')graph=lecturePresentation(graph);
  this.origin=origin||this.origin||{x:150,y:320};
  if(reset){this.drag=null;this.merging=null;this.flows=[];this.particles.replaceChildren();this.burst=false;this.edges.replaceChildren();this.bridgeBirth.clear();for(const b of this.nodes.values()){b.inflation=null;b.birth=null;b.el.style.pointerEvents='';b.el.style.visibility='';b.pinned=false;b.wave=0;b.pulseUntil=0;}}
  this.duration=durationMs;this.selected=selected;this.data=graph.nodes;this.layoutCache=null;const ids=new Set(this.data.map(n=>n.id));
  for(const [id,b]of this.nodes)if(!ids.has(id)){b.el.remove();this.nodes.delete(id);}
  for(const [id,b]of this.bottle)if(this.mode==='bottle'&&!ids.has(id)){b.el.remove();this.bottle.delete(id);this.extracted.delete(id);}
  let changed=false;
  for(const n of creationOrder(this.data)){let b=this.nodes.get(n.id);if(!b){const p=this.lectureLayout().find(x=>x.id===n.id);b={id:n.id,clipId:'pressure-cell-'+this.clipSequence++,x:p.x,y:p.y,r:p.radius,targetR:p.radius,vx:0,vy:0,wave:0,phase:0};if(animate&&!reset){const parent=this.nodes.get(n.parentId)||this.nodes.get(this.data.find(x=>n.demoDuplicate&&!x.demoDuplicate&&x.label===n.label)?.id);b.birth={kind:parent?'split':'root',parentId:parent?.id,from:parent?{x:parent.x,y:parent.y,r:parent.r}:{...this.origin},start:Math.max(performance.now(),parent?.birth?parent.birth.start+parent.birth.duration*.68:0),duration:parent?1450:1350};const pose=birthPose({...b.birth,to:p,radius:p.radius},0);Object.assign(b,pose);if(parent)parent.wave=.8;}b.el=this.createBubble(n,this.root,false);b.el.setAttribute('transform',`translate(${b.x},${b.y})`);this.layer.append(b.el);this.nodes.set(n.id,b);changed=true;
}else if(n.occurrences.length>b.data.occurrences.length){b.wave=.9;b.pulseUntil=performance.now()+1800;b.targetR=n.radius;changed=true;}
   b.data=n;b.el.setAttribute('aria-label',n.label+(n.demoDuplicate?'（同义演示副本）':''));
   if(this.bottleReady&&this.mode==='bottle'){let bottle=this.bottle.get(n.id);if(!bottle){bottle={...b,skin:'bottleSoap',pulseUntil:0,birth:null,inflation:null,manual:null,labelKey:null,compact:false,targetR:n.radius,ringKey:null,el:this.createBubble(n,this.bottleRoot,true),data:n,x:300,y:85,r:n.radius,drop:performance.now()};this.bottleNodes.append(bottle.el);this.bottle.set(n.id,bottle);changed=true;}else{if(bottle.data.importance!==n.importance||bottle.targetR!==n.radius||bottle.data.parentId!==n.parentId||bottle.data.label!==n.label)changed=true;bottle.data={...n,status:this.extracted.has(n.id)?'EXTRACTED_REVIEW':'IN_BOTTLE'};bottle.targetR=n.radius;}}
  }
  this.layoutLecture();if(reset)for(const b of this.nodes.values()){b.x=b.anchorX;b.y=b.anchorY;b.r=b.desiredR;b.vx=0;b.vy=0;}if(changed||reset)this.relayoutBottle(false);this.drawEdges(graph.edges);if(reset)for(const id of this.bridgeBirth.keys())this.bridgeBirth.set(id,performance.now()-1200);this.paintCards();
 }
 createBubble(n,root,bottle){const el=svg('g',{class:'node soap-node learning-node',role:'button',tabindex:0,'aria-label':n.label+(n.demoDuplicate?'（同义演示副本）':''),'data-id':n.sourceId||n.id});addShell(el,bottle?'bottleSoap':'soap');const title=svg('title');title.textContent=n.label;el.append(title);el.append(svg('text',{class:'knowledge-label','text-anchor':'middle','dominant-baseline':'middle','pointer-events':'none'}));
  const activate=()=>{this.focusAppearance=n.sourceId?n.id:null;this.onSelect(n.sourceId||n.id);};
  el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();if(e.shiftKey)this.onDiagram?.(n.sourceId||n.id);else activate();}};
  el.ondblclick=e=>{e.preventDefault();e.stopPropagation();};
  el.onpointerdown=e=>{if(e.button!==0)return;e.stopPropagation();e.preventDefault();this.onDrag?.();const b=(bottle?this.bottle:this.nodes).get(n.id),p=point(root,e);this.drag={b,root,bottle,start:{x:p.x,y:p.y},startScreen:{x:e.clientX,y:e.clientY},offset:{x:b.x-p.x,y:b.y-p.y},moved:false,followers:[]};if(bottle){this.drag.followers=this.eligibleFollowers(n.id);b.data.status='DRAGGING';}b.pinned=true;b.dragX=b.x;b.dragY=b.y;el.setPointerCapture(e.pointerId);};
  el.onpointermove=e=>{const d=this.drag;if(!d||d.b.id!==n.id||d.root!==root)return;e.preventDefault();const p=point(root,e);d.moved||=Math.hypot(e.clientX-d.startScreen.x,e.clientY-d.startScreen.y)>6;let target={x:p.x+d.offset.x,y:p.y+d.offset.y,r:d.b.r};d.b.dragX=target.x;d.b.dragY=target.y;d.b.wave=Math.min(.8,Math.hypot(d.b.dragX-d.b.x,d.b.dragY-d.b.y)/100);};
  const finish=e=>{const d=this.drag;if(!d||d.b.id!==n.id||d.root!==root)return;e.stopPropagation();const b=d.b;this.drag=null;b.pinned=false;
   if(d.moved&&bottle){if(b.dragX>620&&!this.extracted.has(b.id)){this.extractConcept(b.id,d.followers);}else if(this.extracted.has(b.id)&&b.dragX<580){const group=this.groups.findLast(g=>g.includes(b.id))||[b.id];this.returnNodes(group);}else{b.data.status=this.extracted.has(b.id)?'EXTRACTED_REVIEW':'IN_BOTTLE';if(this.extracted.has(b.id))b.reviewManual={x:b.x,y:b.y};}this.relayoutBottle(false);}
   if(d.moved&&!bottle){const target=[...this.nodes.values()].find(other=>other.id!==b.id&&Math.hypot(other.x-b.x,other.y-b.y)<other.r+b.r+20);if(target&&!b.data.sourceId&&!target.data.sourceId&&synonymous(b.data,target.data)){b.wave=1;target.wave=1;this.onMerge?.(b.id,target.id);}else{b.manual={x:b.x,y:b.y};this.layoutLecture();}}
   if(!d.moved){activate();}else{this.onManualMove?.();el.lastDraggedAt=performance.now();b.wave=Math.max(b.wave,.35);}
  };el.onpointerup=finish;el.onpointercancel=e=>{if(this.drag?.b.id===n.id){this.drag.b.pinned=false;this.drag=null;this.relayoutBottle(false);}};return el;
 }
 lectureLayout(){
  if(!this.layoutCache)this.layoutCache=lecturePositions(this.data||[],this.duration);
  return this.layoutCache;
 }
 layoutLecture(){
  if(!this.data)return;
  this.expansion=1;
  for(const point of this.lectureLayout()){
   const body=this.nodes.get(point.id);
   if(!body)continue;
   body.anchorX=body.manual?.x??point.x;
   body.anchorY=body.manual?.y??point.y;
   body.desiredR=point.radius;
   body.targetR=body.inflation?body.r:point.radius;
   body.compact=false;
  }
 }
 drawEdges(edges=[]){const nodeIds=new Set(this.data.map(n=>n.id));this.edgeData=edges.filter(e=>nodeIds.has(e.sourceId)&&nodeIds.has(e.targetId));for(const n of this.data){if(n.parentId&&!this.edgeData.some(e=>[e.sourceId,e.targetId].includes(n.id)&&[e.sourceId,e.targetId].includes(n.parentId)))this.edgeData.push({id:`satellite-${n.id}`,sourceId:n.parentId,targetId:n.id,relation:'parent-child'});for(const other of n.relatedNodeIds||[]){if(nodeIds.has(other)&&!this.edgeData.some(e=>[e.sourceId,e.targetId].includes(n.id)&&[e.sourceId,e.targetId].includes(other)))this.edgeData.push({id:[n.id,other].sort().join(':'),sourceId:n.id,targetId:other,relation:'related'});}}const ids=new Set(this.edgeData.map(e=>e.id));for(const el of [...this.edges.children])if(!ids.has(el.dataset.id)){this.bridgeBirth.delete(el.dataset.id);el.remove();}for(const e of this.edgeData){if(!this.edges.querySelector(`[data-id="${CSS.escape(e.id)}"]`)){const path=svg('path',{'data-id':e.id,fill:e.relation==='parent-child'?'#71b7c826':'#d5b85c12',stroke:e.relation==='parent-child'?'#85c8d8':'#9b884b','stroke-width':1.7,'pointer-events':'none'});this.edges.append(path);this.bridgeBirth.set(e.id,performance.now());}}}
 relayoutBottle(drop=false){
  if(!this.bottleReady)return;
  const packed=bottleSections([...this.bottle.values()].filter(b=>!this.extracted.has(b.id)).map(b=>b.data));
  const layout=packed.positions.filter(p=>!this.extracted.has(p.id));
  this.bottleBottom=packed.bottom;
  this.bottleLeft=Math.min(0,packed.left-45);
  this.bottleTopics=packed.sections;
  const selectedTopic=this.topicSelect.value;
  const sectionOptions=packed.sections.map(section=>{const option=document.createElement('option');option.value=section.id;option.textContent=section.label+' · '+section.count;return option;});
  const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='跳到主题';
  this.topicSelect.replaceChildren(placeholder,...sectionOptions);
  if(packed.sections.some(section=>section.id===selectedTopic))this.topicSelect.value=selectedTopic;
  this.sectionLabels.replaceChildren(...packed.sections.map(section=>{const label=svg('text',{x:section.x,y:215,'text-anchor':'middle',fill:'#a6c8ca','font-size':18});label.textContent=section.label;return label;}));
  const left=packed.left-15,bottom=packed.bottom+50;
  this.bottleRoot.querySelector('.bottle-shell').setAttribute('d',['M182 63 L182 107 Q',left,125,left,207,'L',left,bottom-32,'Q',left,bottom,left+32,bottom,'L518',bottom,'Q550',bottom,'550',bottom-32,'L550 207 Q550 125 418 107 L418 63 Z'].join(' '));
  this.bottleRoot.querySelector('.bottle-highlight').setAttribute('d','M'+(left+15)+' 223 V'+(bottom-70));
  this.bottleRoot.querySelector('.water-line').setAttribute('d','M'+(left+3)+' 180 H547');
  let dropIndex=0;for(const p of layout){const b=this.bottle.get(p.id);b.anchorX=p.x;b.baseX=p.x;b.anchorY=p.y;b.baseY=p.y;b.targetR=p.radius;b.data.status='IN_BOTTLE';if(drop){b.x=p.x;b.y=p.y-18;b.r=p.radius*.82;b.targetR=p.radius;b.vx=0;b.vy=0;b.drop=performance.now();b.enterAt=performance.now()+dropIndex++*55;}this.bottleNodes.append(b.el);}
  const outside=[...this.bottle.values()].filter(b=>this.extracted.has(b.id)),layoutReview=reviewLayout(outside.map(b=>b.data));for(const p of layoutReview){const b=this.bottle.get(p.id);b.anchorX=b.reviewManual?.x??p.x;b.anchorY=b.reviewManual?.y??p.y;b.baseX=b.anchorX;b.baseY=b.anchorY;b.reviewTopic=p.reviewTopic;b.targetR=p.radius;b.data.status='EXTRACTED_REVIEW';this.reviewNodes.append(b.el);}this.reviewTopicCards=layoutReview.cards||[];
  this.reviewCards.replaceChildren(...this.reviewTopicCards.map(c=>{const g=svg('g');g.append(svg('rect',{x:c.x,y:c.y,width:c.width,height:c.height,rx:22,fill:'#102026','fill-opacity':.55,stroke:'#477078','stroke-opacity':.65}));const t=svg('text',{x:c.x+24,y:c.y+38,fill:'#bfe1df','font-size':20,'font-weight':600});t.textContent=c.label;g.append(t);return g;}));
  const selectedTopicId=this.reviewTopicSelect.value;
  this.reviewTopicSelect.replaceChildren(...this.reviewTopicCards.map(c=>new Option(c.label,c.id)));this.reviewTopicSelect.hidden=!this.reviewTopicCards.length;
  if(this.reviewTopicCards.some(c=>c.id===selectedTopicId))this.reviewTopicSelect.value=selectedTopicId;
  this.bottleRight=Math.max(1200,...outside.map(b=>b.anchorX+b.targetR+100),...this.reviewTopicCards.map(c=>c.x+c.width+60));this.bottleWidth=this.bottleRight-this.bottleLeft;this.bottleHeight=Math.max(this.bottleBottom+80,...outside.map(b=>b.anchorY+b.targetR+100),...this.reviewTopicCards.map(c=>c.y+c.height+60));const v=this.bottleRoot.viewBox.baseVal;this.setBottleView({x:v.x,y:v.y,w:v.width,h:v.height});this.bottleRoot.querySelector('.workbench-hint').setAttribute('opacity',outside.length?0:1);
 }

 returnNodes(ids=[...this.extracted]){for(const id of ids){this.extracted.delete(id);const b=this.bottle.get(id);if(b){b.returning={start:performance.now(),from:{x:b.x,y:b.y}};b.data.status='IN_BOTTLE';b.reviewManual=null;b.drop=performance.now();b.wave=.8;}}this.groups=this.groups.filter(g=>g.some(id=>this.extracted.has(id)));this.relayoutBottle(false);if(!this.extracted.size)this.fitBottle();else this.fitReview();this.onReturn?.();}
 returnSelected(){const group=this.groups.findLast(g=>g.includes(this.selected))||[this.selected];this.returnNodes(group);}
 beginMerge(source,target,commit){if(this.merging)return;this.merging={source,target,commit,start:performance.now()};this.nodes.get(source).wave=.9;this.nodes.get(target).wave=.9;}
 collectTranscript(atMs){
  if(this.mode!=='lecture'||this.reduced)return;
  const x=timelineX(atMs,this.duration);
  const now=performance.now();
  for(let i=0;i<5;i++){
   const el=svg('circle',{r:2,fill:'#a3d9de','fill-opacity':.12,stroke:'#a3d9de','stroke-width':1});
   this.particles.append(el);
   this.rawParticles.push({el,x,phase:seedOf(atMs+':'+i)*Math.PI*2,start:now+i*120});
  }
 }
 paintRawParticles(now){
  this.rawParticles=this.rawParticles.filter(particle=>{
   const age=now-particle.start;
   if(age>4200){particle.el.remove();return false;}
   const t=Math.max(0,age)/4200;
   particle.el.setAttribute('cx',particle.x+Math.sin(t*4+particle.phase)*18);
   particle.el.setAttribute('cy',320-Math.sin(particle.phase)*t*64);
   particle.el.setAttribute('r',Math.max(1,5*Math.sin(t*Math.PI)));
   particle.el.setAttribute('opacity',age<0?0:1-t);
   return true;
  });
 }
 transmit(events){const now=performance.now();for(const e of events.filter(e=>e.kind==='NODE_CREATED'||e.kind==='NODE_GROWN')){const b=this.nodes.get(e.payload.id);if(!b||b.birth||e.kind==='NODE_CREATED')continue;const x=this.origin.x;for(let i=0;i<22;i++){const el=svg('circle',{r:3.5,fill:'none',stroke:b.data.occurrences.at(-1)?.colorHSL||'#bfe7e5','stroke-width':1.2});this.particles.append(el);this.flows.push({id:b.id,x,y:320,begin:now+i*45,el,hit:false});}const goal=b.desiredR||b.targetR;b.r=e.kind==='NODE_GROWN'?Math.min(b.r,goal):Math.min(b.r,goal*.74);b.targetR=b.r;b.inflation={start:b.r,goal,contacts:0};}}
 paintCards(){this.cards.replaceChildren();if(!this.burst)return;const b=this.nodes.get(this.selected);if(!b)return;const details=b.data.occurrences.flatMap(o=>o.keyExamples.map(text=>({text,o}))).slice(0,3);const placed=[],v=this.root.viewBox.baseVal;details.forEach(({text,o},i)=>{const candidates=[];for(let y=v.y+105;y<v.y+v.height-80;y+=85)for(const x of [b.x+105,b.x-285,v.x+30,v.x+v.width-285])candidates.push({x,y});const clear=p=>p.x>=v.x+15&&p.x+255<=v.x+v.width-15&&placed.every(q=>p.x+265<q.x||q.x+265<p.x||p.y+80<q.y||q.y+80<p.y)&&[...this.nodes.values()].every(n=>Math.hypot(n.x-Math.max(p.x,Math.min(p.x+255,n.x)),n.y-Math.max(p.y,Math.min(p.y+70,n.y)))>n.r+18);candidates.sort((a,c)=>Math.hypot(a.x-b.x,a.y-b.y)-Math.hypot(c.x-b.x,c.y-b.y));const position=candidates.find(clear)||{x:v.x+30,y:v.y+110+i*85};placed.push(position);const g=svg('g',{transform:`translate(${position.x},${position.y})`,class:'burst-detail'});g.append(svg('rect',{width:255,height:70,rx:12,fill:'#141d23',stroke:o.colorHSL}));const source=svg('text',{x:12,y:19,fill:o.colorHSL,'font-size':10});source.textContent=`课堂例子 · ${Math.floor(o.startTime/60).toString().padStart(2,'0')}:${(o.startTime%60).toString().padStart(2,'0')}`;g.append(source);const lines=text.match(/.{1,19}/gu)||[];lines.slice(0,2).forEach((line,j)=>{const t=svg('text',{x:12,y:38+j*17,fill:'#e8e7df','font-size':11});t.textContent=line;g.append(t);});this.cards.append(g);});}
 drawBody(b,slime,now){const n=b.data,selected=n.id===this.selected,filtered=!this.matches(n),r=b.r,pulse=now<(b.pulseUntil||0)?Math.sin(now/85)*.06:0;let wave=Math.max(b.wave||0,slime&&!this.reduced?1.5+seedOf(n.id)*.6:0);b.el.setAttribute('transform',`translate(${b.x},${b.y}) scale(${1+pulse})`);b.el.classList.toggle('selected',selected);b.el.classList.toggle('temporal-affinity',this.mode!=='lecture'&&this.affinity?.includes(n.id));b.el.setAttribute('opacity',filtered?.16:1);b.el.setAttribute('aria-pressed',String(selected));const shapePhase=now/(800+seedOf(n.id)*650)+seedOf(n.id)*30;paintShell(b.el,r,wave,shapePhase,slime?(b.pinned?.28:Math.min(.24,Math.hypot(b.vx||0,b.vy||0)*.002)+(this.reduced?0:.04+Math.sin(shapePhase)*.04)):b.stretch||0,slime?(b.pinned?Math.atan2(b.dragY-b.y,b.dragX-b.x):Math.atan2(b.vy||0,b.vx||0)):b.shapeAngle||0,slime?4+Math.floor(seedOf(n.id)*3):3);
  if(slime){const surface=b.el.querySelector('.soap-membrane');surface.setAttribute('fill',n.occurrences[0]?.colorHSL||'#80c8c2');surface.setAttribute('fill-opacity','.49');surface.setAttribute('d',membrane(r,wave,shapePhase,4+Math.floor(seedOf(n.id)*3)));}else{const surface=b.el.querySelector('.soap-membrane');surface.setAttribute('fill','url(#'+(b.skin||'soap')+'Body)');surface.removeAttribute('fill-opacity');}
  const outline=b.el.querySelector('.soap-contour');outline.setAttribute('stroke',n.occurrences[0]?.colorHSL||'#8bc8d7');outline.setAttribute('stroke-width',3.6);outline.setAttribute('stroke-opacity',1);const shadow=b.el.querySelector('.soap-shadow');shadow.setAttribute('fill',n.occurrences[0]?.colorHSL||'#8bc8d7');shadow.setAttribute('opacity',.3);outline.setAttribute('d',membrane(r+3,wave,shapePhase,slime?4+Math.floor(seedOf(n.id)*3):3));
  const text=b.el.querySelector('.knowledge-label');const compact=!!b.birth,label=this.labelText?.(n.label)||n.label;paintBubbleLabel(text,label,r,compact,svg);
 }
 paintPressureCells(){this.cellFilm.replaceChildren();this.cellFaces.replaceChildren();this.cellClips.replaceChildren();const bodies=[...this.nodes.values()].filter(b=>!b.birth),cells=pressureCells(bodies),groups=new Map();for(const body of this.nodes.values()){const polygon=cells.clips.get(body.id);if(!polygon){body.el.removeAttribute('clip-path');continue;}const clip=svg('clipPath',{id:body.clipId,clipPathUnits:'userSpaceOnUse'});clip.append(svg('polygon',{points:polygon.map(p=>p.join(',')).join(' ')}));this.cellClips.append(clip);body.el.setAttribute('clip-path','url(#'+body.clipId+')');}
 for(const face of cells.interfaces){for(const id of [face.a,face.b]){let body=this.nodes.get(id),root=body;const seen=new Set();while(root.data.parentId&&!seen.has(root.id)&&this.nodes.has(root.data.parentId)){seen.add(root.id);root=this.nodes.get(root.data.parentId);}if(!groups.has(root.id))groups.set(root.id,new Set());groups.get(root.id).add(body.id);}this.cellFaces.append(svg('path',{d:face.path,fill:'none',stroke:'#d6ece5','stroke-width':1.2,'stroke-linecap':'round','stroke-opacity':.58,class:'pressure-seam'}));}
 for(const ids of groups.values()){const film=svg('g',{filter:'url(#clusterGoo)',opacity:.18*(1-this.expansion)});for(const id of ids){const b=this.nodes.get(id);film.append(svg('circle',{cx:b.x,cy:b.y,r:b.r,fill:'#9bcfc8'}));}this.cellFilm.append(film);}
}
 frame(now){const dt=Math.min(.033,(now-this.last)/1000);this.last=now;this.layoutLecture();this.birthLayer.replaceChildren();
  if(this.merging){const m=this.merging,a=this.nodes.get(m.source),b=this.nodes.get(m.target);if(!a||!b)this.merging=null;else{a.anchorX=b.x;a.anchorY=b.y;a.targetR=1;a.wave=.8;b.wave=.5;if(now-m.start>750){this.merging=null;m.commit();}}}
  if(this.mode==='lecture'){
   const moving=stepBodies([...this.nodes.values()],dt,4);for(const next of moving)Object.assign(this.nodes.get(next.id),next);
   for(const b of this.nodes.values()){
    if(b.birth){const birth=b.birth,parent=this.nodes.get(birth.parentId),from=parent?{x:parent.x,y:parent.y,r:parent.r}:birth.from,t=Math.max(0,Math.min(1,(now-birth.start)/birth.duration)),pose=birthPose({...birth,from,to:{x:b.anchorX,y:b.anchorY},radius:b.desiredR},t);Object.assign(b,pose);b.el.style.visibility=now<birth.start?'hidden':'';b.vx=0;b.vy=0;b.wave=Math.sin(t*Math.PI)*.55;
     if(parent){parent.wave=Math.max(parent.wave||0,pose.neck*.65);const path=filmNeck(parent,b,600);if(path&&t>.1&&t<.94)this.birthLayer.append(svg('path',{d:path,fill:parent.data.occurrences[0]?.colorHSL||'#8fc6c6','fill-opacity':.18*pose.neck,stroke:'#caeee6','stroke-width':1.4,'stroke-opacity':pose.neck*.8,class:'fission-neck'}));}
     else if(t<.75){this.birthLayer.append(svg('circle',{cx:from.x,cy:from.y,r:7+t*20,fill:'none',stroke:'#efd68a',opacity:(1-t)*.6,'stroke-width':1.6}));}
     b.el.style.pointerEvents=t<.75?'none':'';if(t>=1){b.birth=null;b.el.style.pointerEvents='';b.wave=.3;}
    }
    this.drawBody(b,false,now);
   }
   this.paintPressureCells();for(const e of this.edgeData||[]){const a=this.nodes.get(e.sourceId),b=this.nodes.get(e.targetId),el=[...this.edges.children].find(x=>x.dataset.id===e.id);if(!a||!b||!el)continue;const t=Math.min(1,(now-this.bridgeBirth.get(e.id))/1100);if(a.birth||b.birth||(e.relation==='related'&&this.selected!==a.id&&this.selected!==b.id)){el.setAttribute('opacity',0);continue;}const gap=Math.hypot(b.x-a.x,b.y-a.y)-a.r-b.r;if(e.relation==='parent-child'&&gap<0){el.setAttribute('opacity',0);continue;}const neck=e.relation==='parent-child'?filmNeck(a,b,48):null;
    if(neck){el.setAttribute('opacity',0);this.birthLayer.append(svg('path',{d:neck,fill:'#8dd4c7','fill-opacity':.28*t*Math.max(0,1-gap/48),stroke:'#bde5dc','stroke-width':1.3,'stroke-opacity':.7*t*Math.max(0,1-gap/48)}));}
    else{el.setAttribute('d',this.connectionCurve(a,b,false));el.setAttribute('fill','none');el.setAttribute('stroke',e.relation==='parent-child'?'#a6cfc5':'#7c95a6');el.setAttribute('stroke-width',e.relation==='parent-child'?1.7:1.3);el.setAttribute('stroke-linecap','round');el.style.strokeDasharray='1';el.style.strokeDashoffset=1-t;el.setAttribute('pathLength','1');el.setAttribute('opacity',t*(e.relation==='parent-child'?.8:.48));}
   }
   this.paintRawParticles(now);
   for(const f of this.flows){const b=this.nodes.get(f.id),t=(now-f.begin)/1000;if(!b||t<0){f.el.setAttribute('opacity',0);continue;}const d=Math.hypot(b.x-f.x,b.y-f.y),contact=Math.max(.1,1-b.r/d),progress=Math.min(contact,t*.7);f.el.setAttribute('cx',f.x+(b.x-f.x)*progress);f.el.setAttribute('cy',f.y+(b.y-f.y)*progress);f.el.setAttribute('r',Math.max(1,6*(1-progress/contact)+1));f.el.setAttribute('opacity',f.hit?0:1);if(progress>=contact&&!f.hit){f.hit=true;if(b.inflation){const inf=b.inflation;inf.contacts++;b.r=inf.start+(inf.goal-inf.start)*Math.min(1,inf.contacts/22);b.targetR=b.r;if(inf.contacts>=22){b.inflation=null;b.targetR=b.desiredR;}}b.wave=.3;}}
   this.flows=this.flows.filter(f=>{if(now-f.begin>2600){f.el.remove();return false;}return true;});this.paintEdgeMask(this.lectureMask,[...this.nodes.values()]);this.paintCards();this.paintMini();
  }
  if(this.mode==='bottle'&&this.bottleReady)this.stepBottle(now,dt);
  this.raf=requestAnimationFrame(this.frame);
 }
 connectionCurve(a,b,vertical=false){const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1,ux=dx/d,uy=dy/d,ax=a.x+ux*(a.r+7),ay=a.y+uy*(a.r+7),bx=b.x-ux*(b.r+7),by=b.y-uy*(b.r+7);if(vertical&&dy>0){const mid=(ay+by)/2;return `M${ax},${ay} C${ax},${mid} ${bx},${mid} ${bx},${by}`;}const sway=Math.min(36,d*.12),mx=(ax+bx)/2-uy*sway,my=(ay+by)/2+ux*sway;return `M${ax},${ay} Q${mx},${my} ${bx},${by}`;}
 stepBottle(now,dt){const active=this.drag?.bottle?this.drag:null,all=[...this.bottle.values()],current=all.filter(b=>!b.enterAt||now>=b.enterAt);for(const b of all)b.el.setAttribute('visibility',current.includes(b)?'visible':'hidden');this.affinity=active?.followers??[];
  for(const b of current){if(!b.pinned){const phase=seedOf(b.id)*Math.PI*2,inside=!this.extracted.has(b.id);b.anchorY=(b.baseY??600)+(inside&&!this.reduced?Math.sin(now/(1350+phase*100)+phase)*3:0);b.anchorX=(b.baseX??b.anchorX)+(inside&&!this.reduced?Math.sin(now/1900+phase)*4:0);}b.compact=false;if(b.returning){const t=Math.min(1,(now-b.returning.start)/950),ease=t*t*(3-2*t);b.x=b.returning.from.x+(b.anchorX-b.returning.from.x)*ease;b.y=b.returning.from.y+(b.anchorY-b.returning.from.y)*ease;if(t>=1)b.returning=null;}}
  if(active?.moved){active.followers.forEach((id,i)=>{const b=this.bottle.get(id);if(!b||this.extracted.has(id))return;const angle=i*2.399;b.anchorX=active.b.dragX-65-Math.cos(angle)*75;b.anchorY=active.b.dragY+Math.sin(angle)*100;b.data.status='DRAGGING';});}
  const moving=[...stepBodies(current.filter(b=>!this.extracted.has(b.id)),dt,32),...stepBodies(current.filter(b=>this.extracted.has(b.id)),dt,8)];for(const next of moving){const b=this.bottle.get(next.id);Object.assign(b,next);const following=active?.moved&&active.followers.includes(b.id),inside=!this.extracted.has(b.id)&&!b.pinned&&!following&&!b.returning;
   if(inside&&b.enterAt&&now-b.enterAt<2500&&b.y<180+b.r){b.x=Math.max(182+b.r,Math.min(418-b.r,b.x));b.y=Math.max(85,b.y);}else if(inside){b.x=Math.max(this.bottleLeft+30+b.r,Math.min(535-b.r,b.x));b.y=Math.max(180+b.r,Math.min(this.bottleBottom-b.r,b.y));}if(this.extracted.has(b.id)&&!b.pinned){b.x=Math.max(625+b.r,Math.min(this.bottleRight-25-b.r,b.x));b.y=Math.max(140+b.r,Math.min(this.bottleHeight-35-b.r,b.y));}}
  for(let pass=0;pass<8;pass++)for(let i=0;i<moving.length;i++)for(let j=i+1;j<moving.length;j++){const a=this.bottle.get(moving[i].id),b=this.bottle.get(moving[j].id);if(this.extracted.has(a.id)||this.extracted.has(b.id))continue;let dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);if(d<.001){dx=1;dy=0;d=1;}const gap=a.r+b.r+30;if(d<gap){const delta=gap-d,ma=a.pinned?0:b.pinned?1:.5,mb=b.pinned?0:a.pinned?1:.5;a.x-=dx/d*delta*ma;a.y-=dy/d*delta*ma;b.x+=dx/d*delta*mb;b.y+=dy/d*delta*mb;}}
  for(const b of current)this.drawBody(b,!this.extracted.has(b.id),now);
  this.tendrils.replaceChildren();if(active?.moved)for(const id of active.followers){const b=this.bottle.get(id);if(b)this.tendrils.append(svg('path',{d:this.connectionCurve(active.b,b),fill:'none',stroke:b.data.occurrences[0]?.colorHSL,'stroke-width':2.4,'stroke-opacity':.6,class:'gravity-thread'}));}
  const visibleRelations=new Set();this.reviewEdges.replaceChildren();for(const e of this.edgeData||[]){if(!this.extracted.has(e.sourceId)||!this.extracted.has(e.targetId)||(e.relation==='related'&&this.selected!==e.sourceId&&this.selected!==e.targetId))continue;const a=this.bottle.get(e.sourceId),b=this.bottle.get(e.targetId);if(!a||!b)continue;if(a.reviewTopic!==b.reviewTopic&&this.selected!==a.id&&this.selected!==b.id)continue;visibleRelations.add([a.id,b.id].sort().join('|'));this.reviewEdges.append(svg('path',{d:this.connectionCurve(a,b,e.relation==='parent-child'),fill:'none',stroke:e.relation==='parent-child'?'#a3d2c5':'#829aaa','stroke-width':e.relation==='parent-child'?3:2,'stroke-opacity':.9}));}
  this.films.replaceChildren();const outside=current.filter(b=>this.extracted.has(b.id));for(let i=0;i<outside.length;i++)for(let j=i+1;j<outside.length;j++){const a=outside[i],b=outside[j];if(!visibleRelations.has([a.id,b.id].sort().join('|'))||!similarTimeColor(a,b))continue;const d=filmNeck(a,b);if(d)this.films.append(svg('path',{d,fill:a.data.occurrences.at(-1)?.colorHSL||'#9ed7ce','fill-opacity':.16,stroke:'#b3e7dc','stroke-opacity':.58,'stroke-width':1.2,class:'surface-neck'}));}
  this.paintEdgeMask(this.reviewMask,[...this.bottle.values()]);
 }
 paintMini(){
  if(!this.mini)return;this.mini.toggleAttribute('hidden',this.mode!=='lecture');
  const v=this.root.viewBox.baseVal,bodies=[...this.nodes.values()],model=minimapModel(bodies,{x:v.x,y:v.y,w:v.width,h:v.height},this.duration);
  this.miniMapModel=model;this.miniBounds=model.bounds;
  const map=new Map(model.nodes.map(n=>[n.id,n]));
  this.mini.querySelector('.mini-edges').replaceChildren(...(this.edgeData||[]).filter(e=>e.relation==='parent-child').flatMap(e=>{const a=map.get(e.sourceId),b=map.get(e.targetId);return a&&b?[svg('line',{x1:a.x,y1:a.y,x2:b.x,y2:b.y,stroke:'#86ada8','stroke-opacity':.3,'stroke-width':.6})]:[];}));
  this.mini.querySelector('.mini-nodes').replaceChildren(...model.nodes.map((n,i)=>svg('circle',{cx:n.x,cy:n.y,r:n.r,fill:bodies[i].data.occurrences[0]?.colorHSL||'#bdb17c'})));
  const c=model.camera,rect=this.mini.querySelector('.mini-camera');for(const [k,val]of Object.entries({x:c.x,y:c.y,width:c.w,height:c.h,'stroke-width':1.5}))rect.setAttribute(k,val);
 }
}
