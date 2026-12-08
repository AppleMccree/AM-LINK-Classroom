// Shared camera geometry for the lecture and bottle workbench.
export function contentBounds(nodes=[],base={left:0,top:0,right:0,bottom:0},padding=65){
 return nodes.reduce((b,n)=>{const x=n.anchorX??n.x,y=n.anchorY??n.y,r=n.radius??n.r??40;return {left:Math.min(b.left,x-r-padding),top:Math.min(b.top,y-r-padding),right:Math.max(b.right,x+r+padding),bottom:Math.max(b.bottom,y+r+padding)};},{...base});
}
export function clampCamera(v,b){
 const axis=(value,size,min,max)=>size>=max-min?(min+max-size)/2:Math.max(min,Math.min(max-size,value));
 return {...v,x:axis(v.x,v.w,b.left,b.right),y:axis(v.y,v.h,b.top,b.bottom)};
}
export function fitCamera(b,ratio=1){
 const w=Math.max(1,b.right-b.left,(b.bottom-b.top)*ratio),h=w/ratio;
 return {x:(b.left+b.right-w)/2,y:(b.top+b.bottom-h)/2,w,h};
}
export function panCamera(v,dx,dy,b){return clampCamera({...v,x:v.x-dx,y:v.y-dy},b);}
export function zoomCamera(v,factor,p,b,min=280){
 const max=Math.max(15000,b.right-b.left,b.bottom-b.top)*2;
 const w=Math.max(min,Math.min(max,v.w*factor)),h=v.h*w/v.w;
 return clampCamera({x:p.x-(p.x-v.x)*w/v.w,y:p.y-(p.y-v.y)*h/v.h,w,h},b);
}
export function minimapModel(nodes,view,durationMs,width=200,height=140){
 const points=nodes.flatMap(n=>[{x:n.x,y:n.y,r:n.r??n.radius??40},{x:n.anchorX??n.x,y:n.anchorY??n.y,r:n.targetR??n.radius??n.r??40}]);
 const bounds=contentBounds(points,{left:30,top:-90,right:Math.max(1670,150+durationMs/60000*84+150),bottom:730},50);
 const scale=Math.min((width-24)/(bounds.right-bounds.left),(height-36)/(bounds.bottom-bounds.top));
 const ox=(width-(bounds.right-bounds.left)*scale)/2,oy=24+(height-24-(bounds.bottom-bounds.top)*scale)/2;
 const project=(x,y)=>({x:ox+(x-bounds.left)*scale,y:oy+(y-bounds.top)*scale});
 const lo=project(bounds.left,bounds.top),hi=project(bounds.right,bounds.bottom),v1=project(view.x,view.y),v2=project(view.x+view.w,view.y+view.h);
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 const x=clamp(v1.x,lo.x,hi.x-2),y=clamp(v1.y,lo.y,hi.y-2);
 const camera={x,y,w:Math.max(2,clamp(v2.x,x+2,hi.x)-x),h:Math.max(2,clamp(v2.y,y+2,hi.y)-y)};
 return {bounds,scale,ox,oy,camera,nodes:nodes.map(n=>({id:n.id,...project(n.x,n.y),r:Math.max(2,Math.min(4,(n.r??n.radius??40)*scale))})),project};
}
