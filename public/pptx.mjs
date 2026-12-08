// Read only slide XML entries; no archive extraction to the filesystem.
export async function readPptx(buffer,parseXml,{withNotes=false,images}={}){
 const bytes=new Uint8Array(buffer),v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(bytes.length>30*1024*1024)throw new Error('PPTX 请控制在 30 MB 以内');
 const u16=i=>v.getUint16(i,true),u32=i=>v.getUint32(i,true);let eocd=-1;
 for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--){if(u32(i)===0x06054b50){eocd=i;break;}}
 if(eocd<0)throw new Error('无法读取 PPTX，请确认不是旧版 .ppt 或加密文件');
 const count=u16(eocd+10);if(count>20000)throw new Error('课件文件结构过大');let pos=u32(eocd+16);const slides=[];const xmlFiles=new Map();let expanded=0,mediaBytes=0;
 for(let n=0;n<count;n++){
 if(pos+46>bytes.length||u32(pos)!==0x02014b50)throw new Error('PPTX 压缩结构损坏');
 const flags=u16(pos+8),method=u16(pos+10),size=u32(pos+20),rawSize=u32(pos+24),nameLen=u16(pos+28),extra=u16(pos+30),comment=u16(pos+32),offset=u32(pos+42);const name=new TextDecoder().decode(bytes.subarray(pos+46,pos+46+nameLen));pos+=46+nameLen+extra+comment;
 const media=Array.isArray(images)&&images.length<12&&rawSize>0&&rawSize<=500000&&mediaBytes+rawSize<=3000000&&name.match(/^ppt\/media\/[^/]+\.(png|jpe?g|webp)$/i);
 const match=name.match(/^ppt\/slides\/slide(\d+)\.xml$/);if(!match&&!media&&!(withNotes&&/^ppt\/(?:notesSlides\/notesSlide\d+\.xml|slides\/_rels\/slide\d+\.xml\.rels)$/.test(name))&&!['ppt/presentation.xml','ppt/_rels/presentation.xml.rels'].includes(name))continue;
 if(media)mediaBytes+=rawSize;else expanded+=rawSize;if(expanded>6*1024*1024||slides.length>=200)throw new Error('课件文字量过大（最多 200 页）');
 if(flags&1||offset+30>bytes.length||u32(offset)!==0x04034b50)throw new Error('不支持加密或损坏的课件');
 const start=offset+30+u16(offset+26)+u16(offset+28);if(start+size>bytes.length)throw new Error('课件数据不完整');let data=bytes.slice(start,start+size);
 if(method===8){const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();const chunks=[];let length=0;while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>rawSize||length>6*1024*1024){await reader.cancel();throw new Error('课件解压文字量超过限制');}chunks.push(value);}data=new Uint8Array(length);let at=0;for(const chunk of chunks){data.set(chunk,at);at+=chunk.length;}}else if(method!==0)throw new Error('不支持此课件压缩格式');
 if(data.length!==rawSize||data.length>6*1024*1024)throw new Error('课件解压长度无效');
 if(media){
  const ext=media[1].toLowerCase(),mime=ext==='jpg'?'jpeg':ext;
  let binary='';
  for(let i=0;i<data.length;i+=16384)binary+=String.fromCharCode(...data.subarray(i,i+16384));
  images.push('data:image/'+mime+';base64,'+btoa(binary));
  continue;
 }
 const xml=new TextDecoder().decode(data);xmlFiles.set(name,xml);if(!match)continue;let text;
 if(parseXml)text=parseXml(xml);else{const doc=new DOMParser().parseFromString(xml,'application/xml');if(doc.querySelector('parsererror'))throw new Error('幻灯片 XML 损坏');text=[...doc.getElementsByTagNameNS('*','t')].map(e=>e.textContent).join('\n');}
 slides.push({number:Number(match[1]),name,text:text.trim()});
 }
 slides.sort((a,b)=>a.number-b.number);
 const attrs=tag=>Object.fromEntries([...tag.matchAll(/([\w:]+)\s*=\s*["']([^"']*)["']/g)].map(m=>[m[1],m[2]]));
 const presentation=xmlFiles.get('ppt/presentation.xml'),relationships=xmlFiles.get('ppt/_rels/presentation.xml.rels');let ordered=slides;
 if(presentation&&relationships){const targets=new Map([...relationships.matchAll(/<(?:\w+:)?Relationship\b[^>]*>/g)].map(m=>{const a=attrs(m[0]);return [a.Id,a.Target?.startsWith('/')?a.Target.slice(1):'ppt/'+a.Target];}));ordered=[...presentation.matchAll(/<(?:\w+:)?sldId\b[^>]*>/g)].map(m=>{const a=attrs(m[0]);return slides.find(s=>s.name===targets.get(a['r:id']));});if(!ordered.length||ordered.some(s=>!s))throw new Error('无法识别课件的幻灯片顺序，请重新另存 PPTX');}
 if(!ordered.some(s=>s.text)&&!images?.length)throw new Error('未读取到可用文字，可能是纯图片课件；将继续仅使用转录');return ordered.map((s,i)=>{
 const slide={number:presentation?i+1:s.number,text:s.text};
 if(!withNotes)return slide;
 const xml=new DOMParser().parseFromString(xmlFiles.get(s.name),'application/xml');
 const shapes=[...xml.getElementsByTagNameNS('*','sp')];
 const title=shapes.find(shape=>[...shape.getElementsByTagNameNS('*','ph')].some(ph=>['title','ctrTitle'].includes(ph.getAttribute('type'))));
 const rel=xmlFiles.get('ppt/slides/_rels/slide'+s.number+'.xml.rels')||'';
 const noteRef=[...rel.matchAll(/<(?:\w+:)?Relationship\b[^>]*>/g)].map(m=>attrs(m[0])).find(a=>a.Type?.endsWith('/notesSlide'));
 const noteName=noteRef?.Target?.match(/notesSlide\d+\.xml$/)?.[0];
 const notesXml=noteName&&xmlFiles.get('ppt/notesSlides/'+noteName);
 const texts=element=>element?[...element.getElementsByTagNameNS('*','t')].map(e=>e.textContent.trim()).filter(Boolean):[];
 const notes=notesXml?new DOMParser().parseFromString(notesXml,'application/xml'):null;
 const noteText=notes?[...notes.getElementsByTagNameNS('*','sp')].filter(shape=>
  [...shape.getElementsByTagNameNS('*','ph')].some(ph=>ph.getAttribute('type')==='body')).flatMap(texts):[];
 const slideTitle=texts(title).join(' ')||slide.text.split('\n')[0]||'';
 return {...slide,title:slideTitle,bulletText:[...shapes.filter(shape=>shape!==title).flatMap(texts),...noteText],
  text:[slide.text,...noteText].join('\n').trim()};
 });
}
