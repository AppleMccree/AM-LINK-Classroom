export function organicOffset(key){let h=2166136261;for(const ch of String(key)){h^=ch.codePointAt(0);h=Math.imul(h,16777619)>>>0;}return {x:(h%65)-32,y:((h>>>8)%91)-45};}
export function stepBodies(bodies,dt=1/60,gap=7,ignorePair=()=>false){
 const step=Math.min(.033,Math.max(0,dt)),damping=Math.exp(-4.5*step);const next=bodies.map(b=>({...b}));
 for(const b of next){
  if(b.pinned&&Number.isFinite(b.dragX)&&Number.isFinite(b.dragY)){
   const dx=b.dragX-b.x,dy=b.dragY-b.y,dragDamping=Math.exp(-11*step);
   b.vx=(b.vx+dx*110*step)*dragDamping;b.vy=(b.vy+dy*110*step)*dragDamping;b.x+=b.vx*step;b.y+=b.vy*step;
   const effort=Math.hypot(dx,dy);b.stretch=Math.min(.23,effort*.0025+Math.hypot(b.vx,b.vy)*.00014);if(effort>.2)b.shapeAngle=Math.atan2(dy,dx);b.wave=Math.max(b.wave||0,Math.min(.7,effort*.012));
  }else{b.stretch=(b.stretch||0)*Math.exp(-8*step);if(!b.pinned){b.vx=(b.vx+(b.anchorX-b.x)*12*step)*damping;b.vy=(b.vy+(b.anchorY-b.y)*12*step)*damping;b.x+=b.vx*step;b.y+=b.vy*step;}}
  b.r+=(b.targetR-b.r)*Math.min(1,step*5);b.wave=(b.wave||0)*Math.exp(-3*step);b.phase=(b.phase||0)+step*9;
 }
 for(let pass=0;pass<2;pass++)for(let i=0;i<next.length;i++)for(let j=i+1;j<next.length;j++){const a=next[i],b=next[j];if(ignorePair(a,b))continue;let dx=b.x-a.x,dy=b.y-a.y,dist=Math.hypot(dx,dy);const desired=a.r+b.r+gap;if(dist>=desired)continue;if(dist<.001){dx=1;dy=0;dist=1;}const nx=dx/dist,ny=dy/dist,overlap=desired-dist;const ma=a.pinned?0:b.pinned?1:.5,mb=b.pinned?0:a.pinned?1:.5;
 if(!a.pinned){a.x-=nx*overlap*ma;a.y-=ny*overlap*ma;a.vx-=nx*overlap*ma*1.2;a.vy-=ny*overlap*ma*1.2;}if(!b.pinned){b.x+=nx*overlap*mb;b.y+=ny*overlap*mb;b.vx+=nx*overlap*mb*1.2;b.vy+=ny*overlap*mb*1.2;}if(overlap>4){a.wave=Math.min(1,a.wave+overlap/100);b.wave=Math.min(1,b.wave+overlap/100);}}
 return next;
}
export function settleBodies(bodies){let result=bodies.map(b=>({...b,r:b.targetR}));for(let i=0;i<360;i++)result=stepBodies(result,1/60);return result.map(b=>({...b,vx:0,vy:0,wave:0,phase:0}));}
export function stepInterior(bodies,parentRadius,elapsed,dt=1/60,ambient=true){
 const constrain=b=>{const margin=b.r*1.24,limit=Math.max(0,parentRadius*.82-margin),minY=-parentRadius*.43+margin;let x=b.x,y=b.y;if(y<minY){y=minY;if(b.vy<0)b.vy*=-.35;}const distance=Math.hypot(x,y);if(distance>limit){const nx=x/(distance||1),ny=y/(distance||1),speed=b.vx*nx+b.vy*ny;x=nx*limit;y=ny*limit;if(speed>0){b.vx-=nx*speed*1.45;b.vy-=ny*speed*1.45;}if(distance-limit>.1||speed>1)b.wave=Math.max(b.wave||0,.22);}if(y<minY){y=minY;const maxX=Math.sqrt(Math.max(0,limit*limit-y*y));x=Math.max(-maxX,Math.min(maxX,x));if(b.vy<0)b.vy*=-.35;}b.x=x;b.y=y;};
 const prepared=bodies.map(b=>{const phase=organicOffset(b.id).x*.2,next={...b,anchorX:b.baseX+(ambient?Math.sin(elapsed*.65+phase)*parentRadius*.025:0),anchorY:b.baseY+(ambient?Math.cos(elapsed*.53+phase)*parentRadius*.022:0)},anchor={...next,x:next.anchorX,y:next.anchorY,vx:0,vy:0};constrain(anchor);next.anchorX=anchor.x;next.anchorY=anchor.y;if(next.pinned){const target={...next,x:next.dragX,y:next.dragY};constrain(target);next.dragX=target.x;next.dragY=target.y;}return next;});
 const next=stepBodies(prepared,dt,parentRadius*.025);
 for(let pass=0;pass<4;pass++){for(const b of next)constrain(b);for(let i=0;i<next.length;i++)for(let j=i+1;j<next.length;j++){const a=next[i],b=next[j],dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||.001,overlap=a.r+b.r+parentRadius*.025-d;if(overlap<=0)continue;const nx=d===.001?1:dx/d,ny=dy/d,ma=a.pinned?0:b.pinned?1:.5,mb=b.pinned?0:a.pinned?1:.5;a.x-=nx*overlap*ma;a.y-=ny*overlap*ma;b.x+=nx*overlap*mb;b.y+=ny*overlap*mb;}}
 for(const b of next)constrain(b);return next;
}
