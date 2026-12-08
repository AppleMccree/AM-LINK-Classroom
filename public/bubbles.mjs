import {stepBodies,stepInterior,settleBodies,organicOffset} from '/physics.mjs';
import {nodeRadius,nodePosition} from '/core.mjs';
import {timelineX,focusLayout} from '/knowledge-view.mjs';
import {inflationRadius,streamRoute,routePoint,cellBridge,focusItems,membraneRadius,bridgeProgress} from '/bubble-flow.mjs';
import {bubbleDefinitions,addShell,paintShell,membrane} from '/bubble-skin.mjs';
const NS='http://www.w3.org/2000/svg';
const svg=(tag,attrs={})=>{const e=document.createElementNS(NS,tag);for(const [k,v]of Object.entries(attrs))e.setAttribute(k,v);return e;};
export class BubbleScene{
 constructor(root,onSelect,reduced=false){
  Object.assign(this,{root,onSelect,reduced,bodies:[],elements:new Map(),edges:[],particles:[],inflations:new Map(),emitters:[],frame:0,frames:0,token:0,graph:{nodes:[],edges:[]},dragged:false});
  const defs=root.querySelector('defs'),group=svg('g');this.defs=defs;this.bridgeAnimations=new Map();
  group.innerHTML=bubbleDefinitions;
  while(group.firstChild)defs.append(group.firstChild);
  this.edgeMask=svg('mask',{id:'bubbleVoidMask',maskUnits:'userSpaceOnUse',x:-10000,y:-10000,width:20000,height:20000});defs.append(this.edgeMask);
  root.querySelector('#edgesLayer').setAttribute('mask','url(#bubbleVoidMask)');this.focusLayer=svg('g',{id:'focusLayer'});root.append(this.focusLayer);
 }
 cancelFlow(){this.particles=[];this.inflations.clear();this.emitters=[];this.root.querySelector('#particlesLayer').replaceChildren();}
 clear(){this.token++;cancelAnimationFrame(this.frame);this.frame=0;this.manualPhysics=false;this.bodies=[];this.elements.clear();for(const state of this.bridgeAnimations.values())state.clip.remove();this.bridgeAnimations.clear();this.cancelFlow();this.hideFocus();this.root.querySelector('#nodesLayer').replaceChildren();this.root.querySelector('#edgesLayer').replaceChildren();}
 sync(graph,{animate=false,selected=null,reset=false,origin={x:150,y:320},allGraph=graph,durationMs=600000}={}){
  if(reset)this.clear();this.graph=allGraph;this.sceneGraph=graph;this.durationMs=durationMs;const ids=new Set(graph.nodes.map(n=>n.id));
  for(const [id,el]of this.elements)if(!ids.has(id)){el.remove();this.elements.delete(id);this.inflations.delete(id);}
  this.bodies=this.bodies.filter(b=>ids.has(b.id));let changed=false;
  for(const n of graph.nodes){
   let b=this.bodies.find(b=>b.id===n.id),el=this.elements.get(n.id);const p=n.position||nodePosition(n),o=organicOffset(n.label),radius=nodeRadius(n),targetY=n.parentId?320+Math.sin(n.index*2.399963)*165+o.y:p.y+o.y;
   if(!b){
    b={id:n.id,x:animate?origin.x:p.x+o.x,y:animate?origin.y:targetY,anchorX:p.x+o.x,anchorY:targetY,r:animate&&!this.reduced?19:radius,targetR:animate&&!this.reduced?7:radius,desiredR:radius,vx:0,vy:animate?-12:0,wave:animate?.6:0,phase:0};
    this.bodies.push(b);el=this.createNode(n);this.elements.set(n.id,el);this.root.querySelector('#nodesLayer').append(el);changed=true;
   }else if(b.desiredR!==radius){b.desiredR=radius;if(!animate||this.reduced)b.targetR=radius;changed=true;}
   el.classList.toggle('selected',selected===n.id);
  }
  this.edges=graph.edges;const layer=this.root.querySelector('#edgesLayer');
  const edgeIds=new Set(graph.edges.map(e=>e.id));for(const [id,state]of this.bridgeAnimations)if(!edgeIds.has(id)){state.clip.remove();this.bridgeAnimations.delete(id);}
  for(const el of [...layer.children])if(!graph.edges.some(e=>e.id===el.dataset.id)){el.remove();this.bridgeAnimations.get(el.dataset.id)?.clip.remove();this.bridgeAnimations.delete(el.dataset.id);}
  for(const e of graph.edges)if(!this.bridgeAnimations.has(e.id)){const id='bridge_'+e.id.replace(/[^a-zA-Z0-9_-]/g,'_'),clip=svg('clipPath',{id,clipPathUnits:'userSpaceOnUse'}),rect=svg('rect');clip.append(rect);this.defs.append(clip);this.bridgeAnimations.set(e.id,{clip,rect,elapsed:0,progress:animate&&!this.reduced?0:1});layer.append(svg('path',{'data-id':e.id,class:`cell-neck ${e.relation}`,'clip-path':`url(#${id})`}));changed=true;}
  if(reset||(!animate&&changed)||(this.reduced&&changed&&!this.manualPhysics)){for(const b of this.bodies)b.targetR=b.desiredR;this.bodies=settleBodies(this.bodies);}
  this.paint();if(animate||changed)this.wake();
 }
 createNode(n){
  const el=svg('g',{'data-id':n.id,class:'node soap-node',tabindex:0,role:'button','aria-label':n.label});addShell(el);
  const title=svg('text',{'text-anchor':'middle',y:-4,fill:'#f4f0e6','font-size':n.label.length>8?15:18,'font-weight':500});
  for(const [i,line]of(n.label.length>7?[n.label.slice(0,7),n.label.slice(7)]:[n.label]).entries()){const span=svg('tspan',{x:0,dy:i?17:0});span.textContent=line;title.append(span);}
  el.append(title);
  el.onclick=()=>{if(this.dragged){this.dragged=false;return;}this.onSelect(n.id);};el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();this.onSelect(n.id);}};
  let grab=null;const coords=e=>new DOMPoint(e.clientX,e.clientY).matrixTransform(this.root.getScreenCTM().inverse());
  el.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();e.stopPropagation();this.onDrag?.();const b=this.bodies.find(b=>b.id===n.id),p=coords(e);if(!b)return;grab={x:p.x,y:p.y,dx:p.x-b.x,dy:p.y-b.y};b.pinned=true;b.dragX=b.x;b.dragY=b.y;this.dragged=false;el.setPointerCapture(e.pointerId);el.style.cursor='grabbing';this.wake(true);});
  el.addEventListener('pointermove',e=>{if(!grab)return;e.preventDefault();const b=this.bodies.find(b=>b.id===n.id);if(!b)return;const p=coords(e);if(Math.hypot(p.x-grab.x,p.y-grab.y)>5)this.dragged=true;b.dragX=p.x-grab.dx;b.dragY=p.y-grab.dy;b.wave=.55;this.wake(true);});
  const release=()=>{if(!grab)return;grab=null;const b=this.bodies.find(b=>b.id===n.id);if(b){b.pinned=false;b.dragX=undefined;b.dragY=undefined;}el.style.cursor='grab';this.wake(true);};el.addEventListener('pointerup',release);el.addEventListener('pointercancel',release);el.addEventListener('lostpointercapture',release);return el;
 }
 paint(){
  this.edgeMask.replaceChildren(svg('rect',{x:-10000,y:-10000,width:20000,height:20000,fill:'white'}));
  for(const b of this.bodies){const el=this.elements.get(b.id);if(!el)continue;el.setAttribute('transform',`translate(${b.x},${b.y})`);el.setAttribute('data-radius',b.r.toFixed(3));el.setAttribute('data-inflation-target',b.targetR.toFixed(3));paintShell(el,b.r,b.wave,b.phase,b.stretch,b.shapeAngle);el.setAttribute('data-stretch',(b.stretch||0).toFixed(4));el.setAttribute('data-dragging',String(!!b.pinned));const surface=el.querySelector('.soap-membrane');this.edgeMask.append(svg('path',{d:surface.getAttribute('d'),transform:`translate(${b.x},${b.y}) ${surface.getAttribute('transform')}`,fill:'black',stroke:'black','stroke-width':2}));}
  for(const e of this.edges){const a=this.bodies.find(b=>b.id===e.sourceId),b=this.bodies.find(b=>b.id===e.targetId),el=[...this.root.querySelector('#edgesLayer').children].find(el=>el.dataset.id===e.id),state=this.bridgeAnimations.get(e.id);if(a&&b&&el&&state){el.setAttribute('d',cellBridge(a,b).d);const p=state.progress*state.progress*(3-2*state.progress),d=Math.hypot(b.x-a.x,b.y-a.y),height=Math.max(a.r,b.r)*4+40;state.rect.setAttribute('x',a.x-a.r);state.rect.setAttribute('y',a.y-height/2);state.rect.setAttribute('width',2*a.r+Math.max(0,d-a.r+b.r)*p);state.rect.setAttribute('height',height);state.rect.setAttribute('transform',`rotate(${Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI},${a.x},${a.y})`);el.style.opacity=p;el.setAttribute('data-growth',state.progress.toFixed(4));}}
 }
 updateBridges(deltaMs){for(const e of this.edges||[]){const state=this.bridgeAnimations.get(e.id);if(!state||state.progress>=1)continue;const a=this.bodies.find(b=>b.id===e.sourceId),b=this.bodies.find(b=>b.id===e.targetId),ready=a&&b&&a.r>=a.desiredR*.88&&b.r>=b.desiredR*.88&&!this.inflations.has(a.id)&&!this.inflations.has(b.id);state.progress=bridgeProgress(state.elapsed,deltaMs,ready,this.reduced);if(ready)state.elapsed+=deltaMs;}}
 wake(manual=false){
  if(manual)this.manualPhysics=true;
  if(this.reduced&&!this.manualPhysics){for(const b of this.bodies)b.targetR=b.desiredR;this.bodies=settleBodies(this.bodies);this.paint();return;}
  this.frames=0;if(this.frame)return;
  let previous=performance.now();const run=now=>{const dt=Math.max(.001,Math.min(.033,(now-previous)/1000));previous=now;this.bodies=stepBodies(this.bodies,dt);this.updateFlow(now);this.updateBridges(dt*1000);this.paint();this.frames++;if(this.frames<360||this.particles.length||this.emitters.length||this.bodies.some(b=>b.pinned)||[...this.bridgeAnimations.values()].some(s=>s.progress<1))this.frame=requestAnimationFrame(run);else{this.frame=0;this.manualPhysics=false;}};this.frame=requestAnimationFrame(run);
 }
 transmit(events){
  if(this.reduced)return;const now=performance.now(),updates=new Map(),sources=new Set();for(const e of events)if(e.kind!=='EDGE_CREATED'){let id=e.payload.id;const seen=new Set();while(id&&!this.bodies.some(b=>b.id===id)&&!seen.has(id)){seen.add(id);const n=this.graph.nodes.find(n=>n.id===id);id=n?.parentId||this.graph.edges.find(edge=>edge.relation==='parent-child'&&edge.targetId===id)?.sourceId;}if(id&&this.bodies.some(b=>b.id===id))updates.set(id,{...e,payload:{...e.payload,id}});}
  for(const e of updates.values()){
   const b=this.bodies.find(b=>b.id===e.payload.id);if(!b)continue;const origin={x:timelineX(e.availableAtMs,this.durationMs),y:320},count=28;
   this.inflations.set(b.id,{from:Math.min(b.targetR,b.r),to:b.desiredR,total:count,arrived:0});
   for(let j=0;j<count;j++){const el=svg('circle',{r:3.8,fill:'url(#soapBody)',stroke:'url(#soapRim)','stroke-width':.9,opacity:0,class:'injection-particle'});this.root.querySelector('#particlesLayer').append(el);this.particles.push({targetId:b.id,origin,el,start:now+420+j*32,duration:950+j%3*35});}
   if(!sources.has(e.availableAtMs)){const el=svg('g',{class:'timeline-emitter',transform:`translate(${origin.x},320)`}),ring=svg('circle',{fill:'url(#soapBody)',stroke:'url(#soapRim)','stroke-width':1.5,r:5});el.append(ring);this.root.querySelector('#particlesLayer').append(el);this.emitters.push({el,ring,start:now});sources.add(e.availableAtMs);}
  }this.wake();
 }
 updateFlow(now){
  this.emitters=this.emitters.filter(e=>{const age=now-e.start;if(age>1500){e.el.remove();return false;}e.ring.setAttribute('r',age<250?5+Math.sin(age/250*Math.PI/2)*16:4+17*Math.exp(-(age-250)/210));e.ring.setAttribute('opacity',Math.max(0,1-age/1500));return true;});
  this.particles=this.particles.filter(p=>{
   const b=this.bodies.find(b=>b.id===p.targetId);if(!b){p.el.remove();return false;}const t=(now-p.start)/p.duration;if(t<0)return true;
   const contactRadius=membraneRadius(b,Math.atan2(p.origin.y-b.y,p.origin.x-b.x));
   const pos=routePoint(streamRoute(p.origin,{...b,r:contactRadius*.94}),t),r=3.8-2.1*Math.min(1,t/.6);p.el.setAttribute('cx',pos.x);p.el.setAttribute('cy',pos.y);p.el.setAttribute('r',r);p.el.setAttribute('opacity',Math.min(1,t*12)*.95);
   const surface=this.elements.get(b.id)?.querySelector('.soap-membrane'),screenPoint=new DOMPoint(pos.x,pos.y).matrixTransform(this.root.getScreenCTM()),localPoint=screenPoint.matrixTransform(surface.getScreenCTM().inverse());
   if(t>.15&&surface.isPointInFill(localPoint)){
    const inflation=this.inflations.get(b.id);if(inflation){inflation.arrived++;b.targetR=inflationRadius(inflation.from,inflation.to,inflation.arrived,inflation.total);this.elements.get(b.id)?.setAttribute('data-contacts',inflation.arrived);if(inflation.arrived===inflation.total)this.inflations.delete(b.id);}
    const dx=b.x-p.origin.x,dy=b.y-p.origin.y,d=Math.hypot(dx,dy)||1;b.vx+=dx/d*1.5;b.vy+=dy/d*1.5;b.wave=Math.min(.6,b.wave+.12);p.el.remove();return false;
   }return true;
  });
 }
 showFocus(id,segments=[],page=0){
  const n=this.graph.nodes.find(n=>n.id===id);if(!n)return null;
  this.pauseInterior();this.innerBodies=[];this.innerElements=new Map();this.innerElapsed=0;
  this.cancelFlow();for(const b of this.bodies)b.targetR=b.desiredR;this.bodies=settleBodies(this.bodies);this.paint();
  const b=this.bodies.find(b=>b.id===id)||{x:this.focusPosition?.x??750,y:this.focusPosition?.y??320,r:nodeRadius(n)},r=b.r,items=focusItems(this.graph,id,segments).filter(item=>item.kind==='concept');this.focusPosition={x:b.x,y:b.y};this.focusLayer.replaceChildren();this.focusLayer.setAttribute('transform',`translate(${b.x},${b.y})`);this.root.classList.add('inside-bubble');
  const shell=svg('g',{class:'focus-envelope'});addShell(shell);paintShell(shell,r);this.focusLayer.append(shell);this.innerShell=shell;this.innerRadius=r;
  const title=svg('text',{x:0,y:-r*.72,'text-anchor':'middle','font-size':r*.082,fill:'#f4f0e6','font-weight':600});title.textContent=n.label;
  const subtitle=svg('text',{x:0,y:-r*.57,'text-anchor':'middle','font-size':r*.039,fill:'#969188'});subtitle.textContent=items[0]?.kind==='concept'?'子概念 · 点击继续进入':'';this.focusLayer.append(title,subtitle);
  const clip=svg('clipPath',{id:'insideBubbleClip'});clip.append(svg('circle',{r:r*.87}));this.focusLayer.append(clip);const contents=svg('g',{'clip-path':'url(#insideBubbleClip)'});this.focusLayer.append(contents);
  const count=items.length,layout=focusLayout(items,r,page);
  for(const p of layout.items){
   const item=p.item,el=svg('g',{class:'inside-child',transform:`translate(${p.x},${p.y})`,tabindex:0,role:'button','aria-label':item.label});addShell(el);paintShell(el,p.r);
   const text=svg('text',{'text-anchor':'middle',y:0,'font-size':Math.min(r*.052,p.r*.3),fill:'#f4f0e6'}),lines=item.kind==='evidence'?item.label.split('–'):item.label.length>7?[item.label.slice(0,7),item.label.slice(7,16)]:[item.label];for(const [j,line]of lines.entries()){const t=svg('tspan',{x:0,dy:j?p.r*.34:0});t.textContent=line;text.append(t);}el.append(text);
   const hint=svg('text',{'text-anchor':'middle',y:p.r*.55,'font-size':p.r*.18,fill:'#969188'});hint.textContent=item.kind==='concept'?'进入 ↗':'原文 ↗';el.append(hint);const tip=svg('title');tip.textContent=item.text||item.label;el.append(tip);
   const activate=()=>this.onSelect(item.nodeId);this.addInteriorBubble(el,p,item,activate);contents.append(el);
  }
  if(layout.totalPages>1){const nav=svg('g',{class:'inside-pagination'});for(const [label,offset,nextPage]of [['上一页',-.35,page-1],['下一页',.35,page+1]]){if(nextPage<0||nextPage>=layout.totalPages)continue;const button=svg('g',{role:'button',tabindex:0,'aria-label':label,transform:`translate(${r*offset},${r*.86})`});button.append(svg('rect',{x:-r*.12,y:-r*.065,width:r*.24,height:r*.1,rx:r*.025,fill:'#211e15'}));const text=svg('text',{'text-anchor':'middle','font-size':r*.04,fill:'#d5b85c'});text.textContent=label;button.append(text);const activate=()=>this.showFocus(id,segments,nextPage);button.onclick=e=>{e.stopPropagation();activate();};button.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();activate();}};nav.append(button);}const number=svg('text',{x:0,y:r*.86,'text-anchor':'middle','font-size':r*.04,fill:'#969188'});number.textContent=`${layout.page+1} / ${layout.totalPages}`;nav.append(number);this.focusLayer.append(nav);}
  if(!count){const empty=svg('text',{'text-anchor':'middle','font-size':r*.045,fill:'#969188'});empty.textContent='';contents.append(empty);}
  this.startInterior();return {x:b.x,y:b.y,r};
 }
 addInteriorBubble(el,p,item,activate){
  const id=item.nodeId,r=p.r*(.88+Math.min(1,item.importance??.5)*.22);this.innerBodies.push({id,x:p.x,y:p.y,baseX:p.x,baseY:p.y,anchorX:p.x,anchorY:p.y,r,targetR:r,vx:0,vy:0,wave:0,phase:0});this.innerElements.set(id,el);el.dataset.id=id;el.style.cursor='grab';
  let grab=null,moved=false;const coords=e=>new DOMPoint(e.clientX,e.clientY).matrixTransform(this.focusLayer.getScreenCTM().inverse());
  el.onclick=e=>{e.stopPropagation();if(moved){moved=false;return;}activate();};el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();activate();}};
  el.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();e.stopPropagation();this.onInteriorDrag?.();const b=this.innerBodies.find(b=>b.id===id),point=coords(e);if(!b)return;moved=false;grab={x:point.x,y:point.y,dx:point.x-b.x,dy:point.y-b.y};b.pinned=true;b.dragX=b.x;b.dragY=b.y;el.setPointerCapture(e.pointerId);el.style.cursor='grabbing';this.startInterior(true);});
  el.addEventListener('pointermove',e=>{if(!grab)return;e.preventDefault();e.stopPropagation();const b=this.innerBodies.find(b=>b.id===id);if(!b)return;const point=coords(e);if(Math.hypot(point.x-grab.x,point.y-grab.y)>this.innerRadius*.025)moved=true;b.dragX=point.x-grab.dx;b.dragY=point.y-grab.dy;b.wave=.45;this.startInterior(true);});
  const release=()=>{if(!grab)return;grab=null;const b=this.innerBodies.find(b=>b.id===id);if(b){b.pinned=false;b.dragX=undefined;b.dragY=undefined;}el.style.cursor='grab';};el.addEventListener('pointerup',release);el.addEventListener('pointercancel',release);el.addEventListener('lostpointercapture',release);
 }
 paintInterior(){for(const b of this.innerBodies||[]){const el=this.innerElements.get(b.id);if(!el)continue;el.setAttribute('transform',`translate(${b.x},${b.y})`);el.setAttribute('data-stretch',(b.stretch||0).toFixed(4));el.setAttribute('data-dragging',String(!!b.pinned));paintShell(el,b.r,b.wave,b.phase,b.stretch,b.shapeAngle);}}
 startInterior(manual=false){this.paintInterior();if(this.innerFrame||!this.innerBodies?.length||(this.reduced&&!manual))return;let previous=performance.now();const run=now=>{const dt=Math.min(.033,(now-previous)/1000);previous=now;if(!document.hidden){this.innerElapsed+=dt;this.innerBodies=stepInterior(this.innerBodies,this.innerRadius,this.innerElapsed,dt,!this.reduced);this.paintInterior();const energy=this.innerBodies.reduce((sum,b)=>sum+(b.wave||0),0);paintShell(this.innerShell,this.innerRadius,Math.min(.08,energy*.08),this.innerElapsed*3);}if(this.reduced&&!this.innerBodies.some(b=>b.pinned||Math.hypot(b.vx,b.vy)>.3||(b.wave||0)>.01||(b.stretch||0)>.001)){this.innerFrame=0;return;}this.innerFrame=requestAnimationFrame(run);};this.innerFrame=requestAnimationFrame(run);}
 pauseInterior(){cancelAnimationFrame(this.innerFrame);this.innerFrame=0;}
 hideFocus(){this.pauseInterior();this.innerBodies=[];this.innerElements?.clear();this.focusPosition=null;this.root.classList.remove('inside-bubble');this.focusLayer?.replaceChildren();}
}
