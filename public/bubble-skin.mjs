const NS='http://www.w3.org/2000/svg';
const svg=(tag,attrs={})=>{const el=document.createElementNS(NS,tag);for(const [key,value]of Object.entries(attrs))el.setAttribute(key,value);return el;};

// A round, translucent cartoon soap film. All decorative parts share the
// membrane's deformation, while labels remain outside this painted shell.
export const bubbleDefinitions=`
<radialGradient id="soapBody" cx="43%" cy="40%" r="66%">
 <stop offset="0" stop-color="#15191d" stop-opacity=".24"/>
 <stop offset=".43" stop-color="#30414d" stop-opacity=".12"/>
 <stop offset=".72" stop-color="#94dcf2" stop-opacity=".35"/>
 <stop offset=".87" stop-color="#acb4f0" stop-opacity=".48"/>
 <stop offset=".96" stop-color="#82c8de" stop-opacity=".61"/>
 <stop offset="1" stop-color="#f3ffff" stop-opacity=".88"/>
</radialGradient>
<linearGradient id="soapRim" x1="0" y1="0" x2="1" y2="1">
 <stop stop-color="#b2eaf2"/><stop offset=".22" stop-color="#bcb0ec"/>
 <stop offset=".44" stop-color="#f5c1e5"/><stop offset=".65" stop-color="#84d7dc"/>
 <stop offset=".84" stop-color="#d0e49f"/><stop offset="1" stop-color="#b8d9f3"/>
</linearGradient>
<linearGradient id="soapPink" x1="0" y1="0" x2="1" y2="1">
 <stop stop-color="#f0acd6" stop-opacity=".64"/><stop offset=".55" stop-color="#b1a3ed" stop-opacity=".38"/>
 <stop offset="1" stop-color="#97dcec" stop-opacity=".08"/>
</linearGradient>
<linearGradient id="soapAqua" x1="0" y1="1" x2="1" y2="0">
 <stop stop-color="#8ddce9" stop-opacity=".52"/><stop offset=".5" stop-color="#aac7ef" stop-opacity=".28"/>
 <stop offset="1" stop-color="#b3e8c2" stop-opacity=".08"/>
</linearGradient>
<linearGradient id="soapMint" x1="0" y1="0" x2="1" y2="1">
 <stop stop-color="#b6e89f" stop-opacity=".1"/><stop offset=".55" stop-color="#a6e6b9" stop-opacity=".38"/>
 <stop offset="1" stop-color="#85d8e7" stop-opacity=".45"/>
</linearGradient>`;

export function membrane(r,wave=0,phase=0,lobes=3){
 if(wave<.0001)return `M0,${-r} A${r},${r} 0 1 1 0,${r} A${r},${r} 0 1 1 0,${-r} Z`;
 const points=Array.from({length:20},(_,i)=>{const a=i/20*Math.PI*2,rr=r*(1+wave*.055*Math.sin(a*lobes+phase));return [Math.cos(a)*rr*(1+wave*.035),Math.sin(a)*rr*(1-wave*.035)];});
 const mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];let d=`M${mid(points.at(-1),points[0])}`;
 for(let i=0;i<points.length;i++)d+=` Q${points[i]} ${mid(points[i],points[(i+1)%points.length])}`;
 return d+' Z';
}

export function addShell(el,prefix='soap'){
 el.append(
  svg('ellipse',{class:'soap-shadow',fill:'#98b9d7',opacity:.09}),
  svg('path',{class:'soap-contour',fill:'none',stroke:'#689cb3','stroke-opacity':.67}),
  svg('path',{class:'soap-membrane',fill:'url(#soapBody)',stroke:'#f7ffff'}),
  svg('path',{class:'soap-film soap-film-pink',fill:'url(#soapPink)'}),
  svg('path',{class:'soap-film soap-film-aqua',fill:'url(#soapAqua)'}),
  svg('path',{class:'soap-film soap-film-mint',fill:'url(#soapMint)'}),
  svg('path',{class:'soap-inner-rim',fill:'none',stroke:'url(#soapRim)',opacity:.85}),
  svg('path',{class:'soap-highlight',fill:'#fff',opacity:.96}),
  svg('ellipse',{class:'soap-glint-dot',fill:'#fff',opacity:.94}),
  svg('path',{class:'soap-lower-glint',fill:'none',stroke:'#fff','stroke-linecap':'round',opacity:.86})
 );
 if(prefix!=='soap')for(const child of el.children)for(const attribute of ['fill','stroke']){const value=child.getAttribute(attribute);if(value?.includes('url(#soap'))child.setAttribute(attribute,value.replace('url(#soap','url(#'+prefix));}
}

export function paintShell(el,r,wave=0,phase=0,stretch=0,angle=0,lobes=3){
 const degrees=angle*180/Math.PI;
 for(const part of el.children)if(part.classList.contains('soap-shadow')||part.classList.contains('soap-contour')||part.classList.contains('soap-membrane')||part.classList.contains('soap-film')||part.classList.contains('soap-inner-rim')||part.classList.contains('soap-highlight')||part.classList.contains('soap-glint-dot')||part.classList.contains('soap-lower-glint'))part.setAttribute('transform',`rotate(${degrees}) scale(${1+stretch},${1/(1+stretch)}) rotate(${-degrees})`);
 const d=membrane(r,wave,phase,lobes),contour=el.querySelector('.soap-contour'),surface=el.querySelector('.soap-membrane');
 contour.setAttribute('d',d);contour.setAttribute('stroke-width',r*.059);
 surface.setAttribute('d',d);surface.setAttribute('stroke-width',r*.036);
 const rim=el.querySelector('.soap-inner-rim');rim.setAttribute('d',membrane(r*.966,wave,phase,lobes));rim.setAttribute('stroke-width',r*.019);
 const shadow=el.querySelector('.soap-shadow');shadow.setAttribute('rx',r+3);shadow.setAttribute('ry',r+4);
 el.querySelector('.soap-film-pink').setAttribute('d',`M${-.83*r},${-.18*r} C${-.8*r},${-.85*r} ${.03*r},${-1*r} ${.65*r},${-.63*r} C${.16*r},${-.75*r} ${-.29*r},${-.46*r} ${-.83*r},${-.18*r} Z`);
 el.querySelector('.soap-film-aqua').setAttribute('d',`M${-.68*r},${.62*r} C${-.09*r},${.97*r} ${.66*r},${.67*r} ${.84*r},${.14*r} C${.56*r},${.59*r} ${.06*r},${.77*r} ${-.68*r},${.62*r} Z`);
 el.querySelector('.soap-film-mint').setAttribute('d',`M${-.79*r},${.39*r} C${-.27*r},${.08*r} ${.25*r},${.11*r} ${.83*r},${-.26*r} C${.33*r},${.27*r} ${-.24*r},${.33*r} ${-.79*r},${.39*r} Z`);
 el.querySelector('.soap-highlight').setAttribute('d',`M${-.7*r},${-.4*r} C${-.69*r},${-.59*r} ${-.43*r},${-.83*r} ${-.24*r},${-.84*r} C${-.12*r},${-.84*r} ${-.17*r},${-.74*r} ${-.3*r},${-.71*r} C${-.44*r},${-.66*r} ${-.53*r},${-.52*r} ${-.6*r},${-.4*r} C${-.65*r},${-.31*r} ${-.72*r},${-.32*r} ${-.7*r},${-.4*r} Z`);
 const dot=el.querySelector('.soap-glint-dot');dot.setAttribute('cx',r*.025);dot.setAttribute('cy',-r*.81);dot.setAttribute('rx',r*.055);dot.setAttribute('ry',r*.075);
 const lower=el.querySelector('.soap-lower-glint');lower.setAttribute('d',`M${.24*r},${.83*r} A${r*.86},${r*.86} 0 0 0 ${.82*r},${.24*r}`);lower.setAttribute('stroke-width',r*.045);
}
