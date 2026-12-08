export function diagramLayout(nodes,edges){
 const cols=nodes.length<=3?nodes.length:nodes.length===4?2:3,rows=Math.ceil(nodes.length/cols),width=840,height=rows===1?300:560,w=cols===2?260:220,h=202,gap=(width-cols*w)/(cols+1);
 const boxes=nodes.map((n,i)=>{const row=Math.floor(i/cols),col=row%2?cols-1-i%cols:i%cols;return {...n,x:gap+col*(w+gap),y:row*260+66,w,h};});
 const routes=edges.map((e,i)=>{const a=boxes.find(n=>n.id===e.from),b=boxes.find(n=>n.id===e.to);let path,labelX,labelY,labelWidth=120;
  if(a.y===b.y&&Math.abs(a.x-b.x)<w+gap+1){const right=b.x>a.x,sx=right?a.x+w:a.x,ex=right?b.x:b.x+b.w,y=a.y+h/2;path=`M${sx},${y} L${ex},${y}`;labelX=(sx+ex)/2;labelY=y-12;labelWidth=Math.abs(ex-sx)-8;}
  else if(a.y===b.y){const sx=a.x+w/2,ex=b.x+b.w/2,y=48-(i%3)*7;path=`M${sx},${a.y} V${y} H${ex} V${b.y}`;labelX=(sx+ex)/2;labelY=y-8;}
  else{const down=b.y>a.y,sx=a.x+w/2,sy=down?a.y+h:a.y,ex=b.x+b.w/2,ey=down?b.y:b.y+h,mid=(sy+ey)/2+(i%3-1)*12;path=`M${sx},${sy} V${mid} H${ex} V${ey}`;labelX=(sx+ex)/2;labelY=mid-8;}
  return {...e,path,labelX,labelY,labelWidth};
 });return {boxes,routes,width,height};
}
