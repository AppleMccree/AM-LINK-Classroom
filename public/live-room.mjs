import {applyAnalysis, graphAt} from './core.mjs';

const MINUTE = 60000;
export const MAX_CLASS_MS = 4 * 60 * MINUTE;
export function minuteFor({startMs,endMs}) {
  return Math.floor((startMs + endMs) / (2 * MINUTE));
}

const terms = text => {
  const normalized = text.toLowerCase();
  const tokens = normalized.match(/[a-z][a-z0-9-]{1,}|[\p{Script=Han}]+/gu) || [];
  return new Set(tokens.flatMap(token => /[\p{Script=Han}]/u.test(token)
    ? Array.from({length:Math.max(0,token.length-1)},(_,i)=>token.slice(i,i+2)) : [token]));
};

export function matchSlides(sentences, slides) {
  const spoken = terms(sentences.map(s=>s.text).join(' '));
  return slides.map(slide=>{
    const vocabulary = terms(slide.text);
    return {slide, score:[...spoken].filter(word=>vocabulary.has(word)).length / Math.sqrt(vocabulary.size || 1)};
  }).filter(item=>item.score>0).sort((a,b)=>b.score-a.score).slice(0,2).map(item=>item.slide);
}

export class LiveRoom {
  constructor({code,name='实时课堂',slides=[],now=Date.now,analyze,emit=()=>{}}) {
    Object.assign(this,{code,name,slides,now,analyze,emit});
    this.startedAt=now();
    this.segments=new Map();
    this.interim=new Map();
    this.batches=[];
    this.events=[];
    this.pending=Promise.resolve();
  }

  get elapsed() { return this.endAt ?? Math.min(MAX_CLASS_MS,Math.max(0,this.now()-this.startedAt)); }

  snapshot() {
    return {
      type:'STATE_SNAPSHOT', roomCode:this.code, name:this.name, startTimeUnix:this.startedAt,
      elapsedMs:this.elapsed, isLectureEnded:!!this.ended,
      settledBatches:this.batches, segments:[...this.segments.values()].sort((a,b)=>a.startMs-b.startMs),
      interim:[...this.interim.values()], events:this.events,
      nodes:graphAt(this.events,Infinity).nodes,
      slides:this.slides.map(({number,title})=>({number,title}))
    };
  }

  receive({id,startMs,endMs,text,translation='',isFinal}) {
    if(this.ended || typeof id!=='string' || id.length>90 || typeof text!=='string' || !text.trim()
      || !Number.isSafeInteger(startMs) || !Number.isSafeInteger(endMs)
      || startMs<0 || endMs<=startMs || endMs>this.elapsed+1000 || this.segments.has(id)
      || this.segments.size>=10000) return false;
    const sentence={id,startMs,endMs,text:text.trim().slice(0,4000),translation:String(translation).slice(0,4000)};
    if(isFinal===true){
      this.interim.delete(id);
      this.segments.set(id,sentence);
      const batch=this.batches[minuteFor(sentence)];
      if(batch?.settled) {
        // Late final from the recognition service: update the original batch in the ordered queue.
        batch.settled=false;
        this.emit({type:'MINUTE_BATCH_OPENED',...batch});
      }
      this.settle();
    }else{
      if(this.interim.size>=30&&!this.interim.has(id))return false;
      this.interim.set(id,sentence);
    }
    this.emit({type:'SUBTITLE_STREAM',sentenceId:id,startTime:startMs/1000,endTime:endMs/1000,
      textOriginal:sentence.text,textTranslatedZH:sentence.translation,isFinal:isFinal===true,sentence});
    return true;
  }

  tick() {
    if(this.endAt!==undefined)return;
    while((this.batches.length+1)*MINUTE<=this.elapsed) this.open((this.batches.length+1)*MINUTE);
    this.settle();
  }

  open(endMs) {
    const startMs=this.batches.length*MINUTE;
    const batch={batchIndex:this.batches.length,startMs,endMs,intervalLabel:clock(startMs)+'–'+clock(endMs),settled:false,sentences:[],revision:0};
    this.batches.push(batch);
    this.emit({type:'MINUTE_BATCH_OPENED',...batch});
  }

  settle() {
    if(this.settling)return;
    this.settling=true;
    this.pending=this.pending.then(async()=>{
      for(const batch of this.batches) {
        if(batch.settled)continue;
        if(this.endAt===undefined && this.elapsed-batch.endMs<15000 &&
          [...this.interim.values()].some(s=>s.startMs<batch.endMs))break;
        const sentences=[...this.segments.values()].filter(s=>minuteFor(s)===batch.batchIndex);
        const newSentences=sentences.filter(s=>!batch.sentences.some(old=>old.id===s.id));
        const slides=matchSlides(sentences,this.slides);
        const endMs=Math.max(batch.endMs,...sentences.map(s=>s.endMs));
        let error;
        let newEvents=[];
        if(newSentences.length && this.analyze){
          try {
            const known=graphAt(this.events,Infinity).nodes.map(({id,label,parentId,aliases,level})=>({id,label,parentId,aliases,level}));
            const analysis=await this.analyze({segments:newSentences,slides,endMs,known});
            const updated=applyAnalysis(this.events,analysis,[...this.segments.values()],endMs);
            if(updated.length>20000||graphAt(updated,Infinity).nodes.length>500)throw Error('知识图谱超过课堂容量');
            newEvents=updated.slice(this.events.length);
            this.events=updated;
          }catch(e){error=e.message;}
        }
        Object.assign(batch,{settled:true,sentences,isEmpty:!sentences.length,revision:batch.revision+1,slideNumbers:slides.map(s=>s.number),error});
        this.emit({type:'MINUTE_BATCH_SETTLED',...batch,newEvents,updatedNodes:newEvents.filter(e=>e.kind!=='EDGE_CREATED').map(e=>e.payload)});
        if([...this.segments.values()].some(s=>minuteFor(s)===batch.batchIndex&&!sentences.some(old=>old.id===s.id))) {
          batch.settled=false;
          return;
        }
      }
    }).finally(()=>{
      this.settling=false;
      const next=this.batches.find(batch=>!batch.settled);
      if(next&&!(this.endAt===undefined&&this.elapsed-next.endMs<15000&&
        [...this.interim.values()].some(s=>s.startMs<next.endMs)))this.settle();
    });
  }

  async end() {
    if(this.endAt!==undefined)return this.pending;
    this.tick();
    this.endAt=this.elapsed;
    if(this.endAt>this.batches.length*MINUTE)this.open(this.endAt);
    this.interim.clear();
    this.settle();
    do { await this.pending; } while(this.batches.some(batch=>!batch.settled));
    this.ended=true;
    this.emit({type:'LECTURE_ENDED',finalBatch:this.batches.at(-1),allNodes:graphAt(this.events,Infinity).nodes});
  }
}

function clock(ms, precise=false) {
  const seconds=Math.floor(ms/1000);
  const stamp=[Math.floor(seconds/60),seconds%60].map(x=>String(x).padStart(2,'0')).join(':');
  return precise?stamp+'.'+String(ms%1000).padStart(3,'0'):stamp;
}

export function transcriptMarkdown(batches) {
  return batches.map(batch=>{
    const heading='## ['+clock(batch.startMs)+'-'+clock(batch.endMs,true)+'] Batch #'+(batch.batchIndex+1)
      +(batch.slideNumbers?.length?' (Slide '+batch.slideNumbers.join(', ')+')':'');
    const lines=batch.sentences.slice().sort((a,b)=>a.startMs-b.startMs).map(s=>'- ['+clock(s.startMs,true)+' - '+clock(s.endMs,true)+'] '
      +s.text.replace(/\s+/g,' ')+(s.translation?' | ZH: '+s.translation.replace(/\s+/g,' '):''));
    return [heading,...lines].join('\n');
  }).join('\n\n')+'\n';
}
