import assert from 'node:assert/strict';
import {contentBounds,fitCamera,panCamera,zoomCamera,clampCamera,minimapModel} from './public/camera.mjs';
import {reviewLayout} from './public/scene-layout.mjs';
import {timelineX} from './public/knowledge-view.mjs';
import {knowledgeRadius,lecturePositions,lecturePresentation,bottleSections} from './public/learning-model.mjs';
const nodes=Array.from({length:42},(_,i)=>({id:'test-'+i,label:'概念'+i,parentId:i<2?undefined:'test-'+i%2,firstSeenMs:i*45000,importance:(i%10)/10,radius:knowledgeRadius((i%10)/10,.5),occurrences:[]}));
const review=reviewLayout(nodes),a=review.find(n=>n.id==='test-0'),b=review.find(n=>n.id==='test-1');
assert.ok(b.x>a.x+400,'Independent topic trees must be side by side');
assert.equal(review.find(n=>n.id==='test-2').y,review.find(n=>n.id==='test-3').y,'Topic trees must share a top alignment');
const ids0=new Set(nodes.filter(n=>n.id==='test-0'||n.parentId==='test-0').map(n=>n.id));
assert.ok(Math.max(...review.filter(n=>ids0.has(n.id)).map(n=>n.x+n.radius))+100<Math.min(...review.filter(n=>!ids0.has(n.id)).map(n=>n.x-n.radius)));
for(const count of [1,4,17,42]){
 const layout=reviewLayout(nodes.slice(0,count)),bounds=contentBounds(layout);
 for(const ratio of [.55,1.5,2.8]){
  const v=fitCamera(bounds,ratio);
  for(const n of layout){assert.ok(n.x-n.radius>=v.x&&n.x+n.radius<=v.x+v.w);assert.ok(n.y-n.radius>=v.y&&n.y+n.radius<=v.y+v.h);}
 }
}
const lecture=lecturePositions(nodes,2400000),bounds=contentBounds(lecture,{left:30,top:-90,right:3800,bottom:730});
const initial={x:500,y:0,w:1000,h:400};
const lower=panCamera(initial,0,-10000,bounds),upper=panCamera(lower,0,10000,bounds);
assert.ok(lower.y>initial.y,'Vertical pan must reach the lower branches');
assert.equal(lower.y+lower.h,bounds.bottom);assert.equal(upper.y,bounds.top);
const smallest=lecture.reduce((a,b)=>a.y+a.radius>b.y+b.radius?a:b);
assert.ok(smallest.y+smallest.radius<=lower.y+lower.h);
const all=fitCamera(bounds,2),magnified=zoomCamera(all,.25,{x:2000,y:1000},bounds);
assert.ok(magnified.h<all.h);assert.equal(clampCamera({...magnified,y:1e8},bounds).y+magnified.h,bounds.bottom);
assert.ok(knowledgeRadius(.9,.5)/knowledgeRadius(.35,.5)>2,'Core bubbles must be visibly larger');
assert.ok(knowledgeRadius(.7,0)>knowledgeRadius(.4,1),'Volume must not invert a large importance difference');
const bottle=bottleSections(nodes).positions.sort((a,b)=>a.importance-b.importance||a.id.localeCompare(b.id));
for(let i=1;i<bottle.length;i++)assert.ok(bottle[i].y>=bottle[i-1].y);
for(let i=0;i<bottle.length;i++)for(let j=i+1;j<bottle.length;j++)assert.ok(Math.hypot(bottle[i].x-bottle[j].x,bottle[i].y-bottle[j].y)>=bottle[i].radius+bottle[j].radius+17);
assert.deepEqual(lecturePositions(structuredClone(nodes),2400000),lecture,'New classes must use the same rules');
const settled=nodes.map((n,i)=>({...n,parentId:i%14===0?undefined:'test-'+(Math.floor(i/14)*14),stageEndMs:(Math.floor(i/14)+1)*600000}));
const clusters=lecturePositions(settled,2400000);
for(let phase=1;phase<=3;phase++){
 const group=clusters.filter(n=>n.stageEndMs===phase*600000),main=group.find(n=>!n.parentId);
 assert.equal(group.length,14);assert.ok(main.radius>=58);
 assert.ok(group.filter(n=>n.parentId).every(n=>n.radius<=43&&n.radius<main.radius));
 assert.ok(Math.abs(main.x-timelineX((phase-1)*600000))<840);
}
for(let i=0;i<clusters.length;i++)for(let j=i+1;j<clusters.length;j++)assert.ok(Math.hypot(clusters[i].x-clusters[j].x,clusters[i].y-clusters[j].y)>=clusters[i].radius+clusters[j].radius+8,'Stage bubbles must not obscure each other');
const late=[{...nodes[0],parentId:undefined,stageEndMs:600000},...nodes.slice(1,12).map(n=>({...n,parentId:nodes[0].id,stageEndMs:1200000}))];
const presentation=lecturePresentation({nodes:late,edges:[]});
assert.equal(presentation.nodes.filter(n=>n.isStageAnchor).length,1,'Later stages need their own visible topic anchor');
assert.equal(late.length,12,'Presentation must not change stored knowledge');
assert.ok(presentation.nodes.find(n=>n.isStageAnchor).sourceId===nodes[0].id);
const latePositions=lecturePositions(late,4320000);
assert.ok(latePositions.filter(n=>n.stageEndMs===1200000).some(n=>!n.parentId&&n.radius>=58));
const structured=nodes.slice(0,24).map((n,i)=>({...n,parentId:i===0?undefined:i<6?'test-0':i===6?'test-0':i<12?'test-6':i===12?'test-6':'test-12'}));
const compact=reviewLayout(structured);
assert.equal(compact.cards.length,3);assert.ok(compact.cards.every(c=>c.height<=800),'Topic cards must not become tall trees');
assert.equal(new Set(compact.map(n=>n.id)).size,structured.length);
for(const v of [{x:0,y:0,w:9000,h:4000},{x:1500,y:-1800,w:350,h:130},{x:4000,y:1800,w:600,h:280}]){
 const bodies=latePositions.map(n=>({...n,r:n.radius,anchorX:n.x+500,anchorY:n.y-800})),m=minimapModel(bodies,v,4320000);
 assert.equal(m.nodes.length,bodies.length);
 assert.ok(m.nodes.every(n=>n.x-n.r>=0&&n.x+n.r<=200&&n.y-n.r>=20&&n.y+n.r<=140));
 assert.ok(m.camera.x>=0&&m.camera.y>=0&&m.camera.x+m.camera.w<=200.001&&m.camera.y+m.camera.h<=140.001);
 assert.ok(m.camera.w>=2&&m.camera.h>=2);
}
console.log('Passed side-by-side trees, full extraction fit (desktop/mobile), two-axis pan to all branches, zoom bounds, importance sizes, bottle clearance and new-class layout consistency.');
