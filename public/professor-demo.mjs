// Preset classroom evidence. These are authored examples, never model output.
const rows=[
 ['ai','人工智能',null,.95,.90,[180,2100],['人工智能研究如何构建能够感知、推理和行动的智能体。','从系统架构重温人工智能：大模型智能体把感知、推理和工具行动连接起来。'],['Intelligent agents perceive, reason and act.','LLM agents unify perception, reasoning and tool use.'],['智能体通过传感器观察环境，再根据目标选择行动。','例如校园助理：读取课程安排，推理时间冲突，再调用日历工具。']],
 ['turing','图灵测试','ai',.25,.30,[270],['图灵在1950年提出以对话作为检验机器智能的一种历史基准。'],['Turing proposed a conversational benchmark for machine intelligence in 1950.'],['评判者隔着终端与人和机器交谈，尝试区分两者。']],
 ['ml','机器学习',null,.88,.85,[600,1680],['机器学习从数据中学习规律，替代逐条编写规则。','再次讨论机器学习：用损失衡量误差，通过反向传播计算梯度并更新参数。'],['Machine learning learns statistical patterns from data.','Backpropagation computes gradients for parameter optimization.'],['垃圾邮件分类器从带标签的邮件中学习，而不是只依赖手写关键词。','训练循环：预测 → 计算损失 → 反向传播 → 更新参数。']],
 ['overfit','过拟合与正则化','ml',.62,.50,[750],['过拟合是模型记住训练样本却难以泛化；L2与Dropout可缓解这一问题。'],['L2 and Dropout help prevent overfitting and improve generalization.'],['训练误差很低、验证误差却升高，是需要检查过拟合的信号。']],
 ['svm','支持向量核技巧','ml',.20,.28,[1140],['核技巧是深度学习之前的一项历史补充：隐式计算高维空间中的相似度。'],['Kernel tricks implicitly compare samples in higher-dimensional feature spaces.'],['原空间中不能用直线分开的两类样本，映射后可能被一个平面分开。']],
 ['nlp','自然语言处理',null,.85,.80,[1200],['自然语言处理用计算方法分析、理解和生成人类语言。'],['NLP analyzes, understands and generates human language.'],['翻译、问答与摘要共享文本表示与语言建模基础。']],
 ['token','分词与BPE','nlp',.45,.42,[1320],['BPE通过逐步合并高频片段构建子词词表，是现代语言模型常见的切分方式。'],['BPE builds subword vocabularies by merging frequent adjacent symbols.'],['常见词可以整体表示，少见词则拆成可复用的子词片段。']],
 ['attn','Transformer与自注意力',null,.92,.88,[1860,2460],['自注意力通过查询Q、键K和值V计算序列中各位置的联系，支持并行建模。','重访自注意力：长上下文中，标准注意力矩阵的计算与存储开销随序列长度平方增长。'],['Query, key and value enable parallel sequence modeling.','Standard attention has quadratic complexity in sequence length.'],['“它”对应句中的哪个对象，要结合其他词的上下文来判断。','序列长度翻倍时，标准注意力矩阵元素数量约变为四倍。']],
 ['pos','位置编码','attn',.32,.32,[1980],['位置编码为注意力注入顺序信息，常用方法包括正弦编码与旋转位置编码RoPE。'],['Sinusoidal or rotary positional embeddings inject sequence order.'],['“小狗追小猫”和“小猫追小狗”词相同，顺序不同会改变意思。']],
 ['ethics','幻觉与对齐','ai',.55,.48,[2280],['大模型可能生成缺乏事实依据的内容；检索依据、核对来源与人类反馈有助于改善可靠性。'],['Grounding and human feedback help address hallucination and alignment.'],['回答附上可核查的来源，比仅给出听起来合理的结论更有助于核验。']]
];
const stamp=t=>`${String(Math.floor(t/60)).padStart(2,'0')}:${String(t%60).padStart(2,'0')}`;
export function professorSession(windowMs=60000){
 const segments=[],events=[];let index=0;const available=t=>Math.min(2700000,Math.ceil(t/windowMs)*windowMs);
 for(const [key,label,parent,importance,knowledgeVolume,times,zh,en,examples] of rows){
  const id='node-'+key,segmentIds=[];
  times.forEach((start,i)=>{const sid=`${id}-seg-${i+1}`;segments.push({id:sid,startMs:start*1000,endMs:(start+60)*1000,text:zh[i],transcriptEN:en[i],keyExamples:[examples[i]||examples[0]]});segmentIds.push(sid);const payload={id,label,parentId:parent?'node-'+parent:null,level:parent?'concept':'topic',index,importance,importanceSource:'preset',knowledgeVolume:knowledgeVolume*(times.length>1&&i===0?.72:1),aliases:[],segmentIds:[...segmentIds],firstSeenMs:times[0]*1000,availableAtMs:available((start+60)*1000),explanation:zh[i],explainedDurationMs:segmentIds.length*60000,slideNumbers:[]};events.push({id:`preset-${id}-${i}`,kind:i?'NODE_GROWN':'NODE_CREATED',availableAtMs:available((start+60)*1000),payload,evidenceSegmentIds:[sid]});});index++;
 }
 segments.push({id:'lecture-closing',startMs:2520000,endMs:2700000,text:'回顾：人工智能、机器学习、自然语言处理与自注意力之间的联系。请依据自己的理解复习知识瓶中的概念。'});
 segments.sort((a,b)=>a.startMs-b.startMs);
 const links=[['ai','turing'],['ai','ethics'],['ml','overfit'],['ml','svm'],['nlp','token'],['attn','pos'],['ai','ml'],['ml','nlp'],['nlp','attn']];
 for(const [a,b] of links){const sourceId='node-'+a,targetId='node-'+b,parent=rows.find(r=>r[0]===b)[2]===a;events.push({id:`edge-${a}-${b}`,kind:'EDGE_CREATED',availableAtMs:available(Math.max(rows.find(r=>r[0]===a)[5][0],rows.find(r=>r[0]===b)[5][0])*1000+60000),payload:{id:`${sourceId}:${targetId}`,sourceId,targetId,relation:parent?'parent-child':'related',evidenceSegmentIds:[]}});}
 events.sort((a,b)=>a.availableAtMs-b.availableAtMs);
 return {version:1,id:globalThis.crypto.randomUUID(),name:'人工智能导论',createdAt:Date.now(),segments,warnings:[],durationMs:2700000,windowMs,slides:[],events,processed:Array.from({length:Math.ceil(2700000/windowMs)},(_,i)=>Math.min(2700000,(i+1)*windowMs)),metrics:[],mock:true,professorPreset:true,edits:[],importanceOverrides:{}};
}
export const professorMd=()=>{const s=professorSession();return '# 人工智能导论 · 45分钟预设课堂\n\n'+s.segments.map(s=>`[${stamp(s.startMs/1000)}–${stamp(s.endMs/1000)}] ${s.text}`).join('\n\n');};
