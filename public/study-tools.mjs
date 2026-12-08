export function installStudyTools({getContext,getHeaders,getLanguage,onSummary,onReadSource,onViewChange}){
 const english=()=>getLanguage()==='en';
 const label=(zh,en)=>english()?en:zh;
 const menu=document.createElement('div');
 menu.className='study-context-menu';
 menu.hidden=true;
 menu.setAttribute('role','menu');
 const askAction=document.createElement('button');
 askAction.setAttribute('role','menuitem');
 menu.append(askAction);
 document.body.append(menu);

 const panel=document.createElement('aside');
 panel.className='study-qa panel';
 panel.setAttribute('data-original-language','');
 panel.hidden=true;
 panel.innerHTML='<header><h2></h2><button type="button" class="icon-button" aria-label="Close">×</button></header><p class="study-selection"></p><div class="study-answers" aria-live="polite"></div><form><label for="studyQuestion"></label><textarea id="studyQuestion" rows="3" maxlength="2000" required></textarea><button class="primary"></button></form>';
 document.body.append(panel);
 const title=panel.querySelector('h2'),close=panel.querySelector('header button');
 const selectionLabel=panel.querySelector('.study-selection'),answers=panel.querySelector('.study-answers');
 const form=panel.querySelector('form'),question=panel.querySelector('textarea'),submit=form.querySelector('button');
 let selectedContext,controller,menuContext,conversationSession,history=[];
 function open(context){
  if(!context?.session)return;
  controller?.abort();
  controller=null;
  submit.disabled=false;
  if(conversationSession!==context.session.id){answers.replaceChildren();history=[];conversationSession=context.session.id;}
  selectedContext=context;
  title.textContent=label('课堂问答','Class Q&A');
  selectionLabel.textContent=context.selection;
  form.querySelector('label').textContent=label('你的问题','Your question');
  submit.textContent=label('提问','Ask');
  question.placeholder=label('解释一下这个知识点，和前面内容有什么关系？','Explain this concept and its connection to the class.');
  panel.hidden=false;
  menu.hidden=true;
  question.focus();
 }
 close.onclick=()=>{panel.hidden=true;controller?.abort();};
 document.addEventListener('contextmenu',event=>{
  const text=window.getSelection()?.toString().trim().slice(0,4000);
  const bubble=event.target.closest?.('.learning-node');
  if(!text&&!bubble)return;
  const context=getContext({nodeId:bubble?.dataset.id,selection:text});
  if(!context?.session)return;
  event.preventDefault();
  menuContext=context;
  askAction.textContent=label('就此内容向 AI 提问','Ask AI about this');
  menu.hidden=false;
  menu.style.left=Math.min(event.clientX,window.innerWidth-menu.offsetWidth-12)+'px';
  menu.style.top=Math.min(event.clientY,window.innerHeight-menu.offsetHeight-12)+'px';
 });
 askAction.onclick=()=>open(menuContext);
 document.addEventListener('pointerdown',event=>{if(!menu.contains(event.target))menu.hidden=true;});
 document.addEventListener('keydown',event=>{if(event.key==='Escape'){menu.hidden=true;panel.hidden=true;controller?.abort();}});
 const detailAsk=document.createElement('button');
 detailAsk.className='secondary';
 detailAsk.textContent='提问';
 document.getElementById('openDiagramBtn').before(detailAsk);
 detailAsk.onclick=()=>open(getContext({}));
 function paragraph(parent,heading,text){
  if(!text)return;
  const h=document.createElement('h3'),p=document.createElement('p');
  h.textContent=heading;p.textContent=text;
  parent.append(h,p);
 }
 form.onsubmit=async event=>{
  event.preventDefault();
  const current=getContext({});
  if(!selectedContext||current?.session?.id!==selectedContext.session.id)return;
  const prompt=question.value.trim();
  if(!prompt)return;
  controller?.abort();
  const active=new AbortController();
  controller=active;
  const context=getContext({nodeId:selectedContext.nodeId,selection:selectedContext.selection});
  const entry=document.createElement('article');
  paragraph(entry,label('问题','Question'),prompt);
  const progress=document.createElement('p');
  progress.className='material-note';
  progress.textContent=label('正在核对课堂转录…','Checking the class transcript…');
  entry.append(progress);answers.append(entry);
  submit.disabled=true;
  try{
   const response=await fetch('/api/classroom/ask',{
    method:'POST',headers:getHeaders(),signal:AbortSignal.any([active.signal,AbortSignal.timeout(100000)]),
    body:JSON.stringify({
     question:prompt,selection:context.selection,language:getLanguage(),
     roomCode:context.session.liveRoomCode,segments:context.session.liveRoomCode?undefined:context.segments,
     endMs:context.endMs,history:history.slice(-6)
    })
   });
   const result=await response.json();
   if(!response.ok)throw Error(result.error||'问答暂时不可用');
   if(active.signal.aborted)return;
   progress.remove();
   paragraph(entry,label('课堂依据','From the class'),result.classroomAnswer);
   paragraph(entry,label('AI 补充解释','AI explanation'),result.additionalExplanation);
   for(const source of result.sources||[]){
    const button=document.createElement('button');
    button.className='study-source';
    button.textContent=Math.floor(source.startMs/60000)+':'+String(Math.floor(source.startMs/1000)%60).padStart(2,'0')+' · '+source.quote;
    button.onclick=()=>onReadSource(source);
    entry.append(button);
   }
   history.push({role:'user',content:prompt},{role:'assistant',content:result.classroomAnswer+'\n'+result.additionalExplanation});
   history=history.slice(-6);
   question.value='';
  }catch(error){
   progress.textContent=active.signal.aborted?label('已取消','Canceled'):error.message;
  }finally{
   if(controller===active){controller=null;submit.disabled=false;}
   entry.scrollIntoView({block:'nearest',behavior:'smooth'});
  }
 };

 const toolbar=document.createElement('section');
 toolbar.className='study-summary-bar';
 toolbar.hidden=true;
 toolbar.innerHTML='<div><span class="summary-state"></span><small></small></div><div class="settings-buttons"><button type="button" class="secondary" data-view="process">课堂过程</button><button type="button" class="secondary" data-view="summary">课后总结</button><button type="button" class="secondary" data-action="summarize">AI 整理全课</button></div>';
 document.querySelector('.playback').before(toolbar);
 const summaryState=toolbar.querySelector('.summary-state');
 const summaryButton=toolbar.querySelector('[data-action]');
 const summaryView=toolbar.querySelector('[data-view="summary"]');
 const processView=toolbar.querySelector('[data-view="process"]');
 let summaryController,summarySession;
 for(const button of toolbar.querySelectorAll('[data-view]'))button.onclick=()=>onViewChange(button.dataset.view);
 summaryButton.onclick=async()=>{
  const context=getContext({});
  if(!context?.session)return;
  summaryController?.abort();
  const active=new AbortController();
  summaryController=active;
  summarySession=context.session.id;
  summaryButton.hidden=!!context.session.liveRoomCode;summaryButton.disabled=true;
  summaryState.textContent=label('正在整理全课知识…','Organizing the full class…');
  try{
   const room=context.session.liveRoomCode;
   const response=await fetch(room?'/api/live/'+room+'/summary':'/api/summary',{
    method:'POST',headers:getHeaders(),signal:AbortSignal.any([active.signal,AbortSignal.timeout(110000)]),
    body:JSON.stringify(room?{}:{segments:context.session.segments,events:context.session.events,slides:context.session.slides,endMs:context.session.durationMs})
   });
   const result=await response.json();
   if(!response.ok)throw Error(result.error||'整理失败');
   if(result.state!=='settled')throw Error(label('逐段分析尚未完成，稍后重试','The transcript analysis is still running. Try again shortly.'));
   if(getContext({})?.session.id!==summarySession)return;
   onSummary(result.summary);
   summaryState.textContent=label('课后整理已完成','Class summary ready');
  }catch(error){if(!active.signal.aborted)summaryState.textContent=error.message;}
  finally{if(summaryController===active){summaryController=null;summaryButton.disabled=false;}}
 };
 return {
  sync(session,mode,selected){
   summaryButton.hidden=!!session?.liveRoomCode;
   toolbar.hidden=!session||!session.segments.length||session.desktopStreaming===true;
   summaryView.disabled=!session?.summary;
   summaryView.setAttribute('aria-pressed',String(mode==='summary'));
   processView.setAttribute('aria-pressed',String(mode!=='summary'));
   detailAsk.hidden=!selected;
   toolbar.querySelector('small').textContent=session?.summary?label('课堂过程保留原来的时间与证据','The original timeline and evidence remain available'):label('全课结束后重新核对概念、关系和重要性','Review concepts, relationships and importance after class');
   if(!summaryController)summaryState.textContent=session?.summary?label('课后整理已完成','Class summary ready'):label('课后知识整理','Class review');
   if(selectedContext&&selectedContext.session.id!==session?.id){panel.hidden=true;controller?.abort();selectedContext=null;}
  }
 };
}
