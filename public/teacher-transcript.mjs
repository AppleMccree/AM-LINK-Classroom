export function originalTranscriptMarkdown(snapshot){
 const safe=value=>String(value??'').replace(/[\r\n]+/g,' ').trim();
 const stamp=ms=>{
  const total=Math.floor(ms/1000);
  return String(Math.floor(total/60)).padStart(2,'0')+':'+String(total%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0');
 };
 const lines=['# '+safe(snapshot.name),'','- 课堂 ID：'+snapshot.roomId,
  '- 开始时间：'+new Date(snapshot.startTimeUnix).toISOString(),
  '- 结束时间：'+(snapshot.endedAt?new Date(snapshot.endedAt).toISOString():'未结束'),
  '- 识别语言：'+safe(snapshot.language),''];
 const groups=new Map();
 for(const sentence of snapshot.segments){
  const minute=Math.floor(sentence.startMs/60000);
  if(!groups.has(minute))groups.set(minute,[]);
  groups.get(minute).push(sentence);
 }
 for(const [minute,sentences] of [...groups].sort((a,b)=>a[0]-b[0])){
  lines.push('## ['+stamp(minute*60000)+'–'+stamp((minute+1)*60000)+'] Batch #'+(minute+1),'');
  for(const sentence of sentences){
   lines.push('['+stamp(sentence.startMs)+' - '+stamp(sentence.endMs)+'] '+safe(sentence.text)+(sentence.slidePage?' [PPT '+sentence.slidePage+']':''));
  }
  lines.push('');
 }
 return lines.join('\n');
}
