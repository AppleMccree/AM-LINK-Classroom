import {makeWindows,applyAnalysis,graphAt} from './core.mjs';
export const demoMd=`# 神经网络入门：从神经元到模型训练
[00:00–00:30] 今天我们学习神经网络。神经网络由许多相互连接的计算单元组成，可以从数据中学习输入与输出之间的映射。
[00:30–01:00] 我们把这些计算单元称为神经元。一个神经元接收输入，对输入加权求和，再输出计算结果。
[01:00–01:30] 神经元的每条输入连接都有一个权重。权重决定不同输入对结果产生多大的影响。
[01:30–02:00] 除了权重，还有偏置。偏置可以调节神经元的响应位置，使模型更灵活。
[02:00–02:30] 加权求和之后，我们使用激活函数变换结果。激活函数为神经网络引入非线性。
[02:30–03:00] 常见的激活函数包括 ReLU。ReLU 在输入小于零时输出零，在正输入区间保持输入值。
[03:00–03:30] 多个神经元组成一层，多层连接形成神经网络。输入层、隐藏层和输出层各有分工。
[03:30–04:00] 数据从输入层经过隐藏层传到输出层，这个过程称为前向传播。
[04:00–04:30] 我们通过损失函数衡量预测结果和实际目标之间的差距。
[04:30–05:00] 例如回归任务可以使用均方误差。损失函数提供了一个可以优化的目标。
[05:00–05:30] 反向传播从损失函数出发，利用链式法则计算各个权重对损失的梯度。
[05:30–06:00] 反向传播沿网络的反方向传递梯度，使我们知道每个参数应该如何调整。
[06:00–06:30] 梯度下降根据梯度更新权重，沿损失减小的方向逐步移动。
[06:30–07:00] 学习率控制每次更新的步长。学习率过大可能不稳定，过小则训练缓慢。
[07:00–07:30] 回到神经网络，训练是前向传播、计算损失、反向传播和参数更新的循环。
[07:30–08:00] 之前讲过的权重会在训练中不断调整，神经元逐渐学会提取数据中的规律。
[08:00–08:30] 如果模型在训练集表现很好，在新数据上表现差，这种现象叫过拟合。
[08:30–09:00] 我们使用验证集观察泛化表现，避免只记住训练样本。
[09:00–09:30] 正则化可以限制模型复杂度，帮助缓解过拟合。
[09:30–10:00] 总结：神经网络由神经元组成，经激活函数表达非线性，通过损失函数、反向传播和梯度下降完成学习。`;
export function demoAnalysis(window,known){
 const definitions=[
  {label:'神经网络',explanation:'相互连接的计算单元学习输入与输出的映射。',test:/神经网络/,importance:1},
  {label:'神经元',explanation:'接收输入、加权求和并输出结果的计算单元。',test:/神经元/,parent:0,importance:.45},
  {label:'权重与偏置',explanation:'权重调整输入影响，偏置调节响应位置。',test:/权重|偏置/,parent:1,importance:.25},
  {label:'激活函数',explanation:'对加权结果进行变换，引入非线性。',test:/激活函数|ReLU|非线性/,parent:0,importance:.75},
  {label:'前向传播',explanation:'数据从输入层经过隐藏层到达输出层。',test:/前向传播|输入层|隐藏层|输出层/,parent:10,importance:.3},
  {label:'损失函数',explanation:'衡量预测结果与目标之间的差距。',test:/损失函数|均方误差|优化目标/,parent:10,importance:.85},
  {label:'反向传播',explanation:'利用链式法则沿网络反向计算梯度。',test:/反向传播|链式法则/,parent:10,importance:.9},
  {label:'梯度下降',explanation:'依据梯度向损失减小的方向更新参数。',test:/梯度下降|学习率|参数更新/,parent:10,importance:.85},
  {label:'过拟合',explanation:'训练表现好，但在新数据上表现较差。',test:/过拟合|验证集/,parent:11,importance:.4},
  {label:'正则化',explanation:'限制模型复杂度，帮助缓解过拟合。',test:/正则化/,parent:11,importance:.2},
  {label:'训练与优化',explanation:'通过前向计算、损失与梯度更新，让模型逐步学习。',test:/训练|损失|梯度|前向传播|学习率|反向传播/,importance:.9},
  {label:'泛化与过拟合',explanation:'观察模型在新数据上的表现，并限制过度拟合。',test:/过拟合|验证集|泛化|正则化/,importance:.65}
 ];
 const evidence=new Map();for(let i=0;i<definitions.length;i++){const ids=window.segments.filter(s=>definitions[i].test.test(s.text)).map(s=>s.id);if(ids.length)evidence.set(i,ids);}
 const requireParent=i=>{const parent=definitions[i].parent;if(parent===undefined)return;if(!known.some(n=>n.label===definitions[parent].label)&&!evidence.has(parent))evidence.set(parent,[...evidence.get(i)]);requireParent(parent);};for(const i of [...evidence.keys()])requireParent(i);
 const ref=i=>known.find(n=>n.label===definitions[i].label)?.id||definitions[i].label;
 const order=[0,10,11,1,2,3,4,5,6,7,8,9].filter(i=>evidence.has(i));
 const nodes=order.map(i=>{const d=definitions[i];return {id:known.find(n=>n.label===d.label)?.id,label:d.label,level:d.parent===undefined?'topic':'concept',parentId:d.parent===undefined?undefined:ref(d.parent),explanation:d.explanation,importance:d.importance,importanceReason:'示例预设的课堂重点，非真实 AI 判断',segmentIds:evidence.get(i),aliases:[],slideNumbers:[]};});
 const edges=order.filter(i=>definitions[i].parent!==undefined).map(i=>({sourceId:ref(definitions[i].parent),targetId:ref(i),relation:'parent-child',segmentIds:evidence.get(i)}));
 if(evidence.has(7)&&(known.some(n=>n.label===definitions[2].label)||evidence.has(2)))edges.push({sourceId:ref(2),targetId:ref(7),relation:'related',segmentIds:evidence.get(7)});
 // A shared passage already explains the relationship: emit it in this batch.
 const topicEvidence=new Map();for(const [i,ids]of evidence){let root=i;while(definitions[root].parent!==undefined)root=definitions[root].parent;if(!topicEvidence.has(root))topicEvidence.set(root,new Set());for(const id of ids)topicEvidence.get(root).add(id);}
 const topics=[...topicEvidence.keys()];for(let i=0;i<topics.length;i++)for(let j=i+1;j<topics.length;j++){const source=topics[i],target=topics[j],shared=[...topicEvidence.get(source)].filter(id=>topicEvidence.get(target).has(id));if(shared.length)edges.push({sourceId:ref(source),targetId:ref(target),relation:'related',segmentIds:shared});}
 return {nodes,edges};
}
export function buildDemoTimeline(segments,windowMs){let events=[];const processed=[];for(const w of makeWindows(segments,windowMs)){events=applyAnalysis(events,demoAnalysis(w,graphAt(events,Infinity).nodes),segments,w.endMs);processed.push(w.endMs);}return {events,processed};}
