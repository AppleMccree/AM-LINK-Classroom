const translations = {
 'AM-LINK 教师端':['AM-LINK 教員用','AM-LINK Teacher'],
 'AM-LINK · 教师端':['AM-LINK · 教員用','AM-LINK · Teacher'],
 '打开学生端 ↗':['学生用ページ ↗','Student page ↗'],
 '课堂转录':['授業の文字起こし','Class transcription'],
 '录制设置':['録音設定','Recording settings'],
 '课程名称':['授業名','Class name'],
 '未命名课堂':['無題の授業','Untitled class'],
 '授课语言':['授業言語','Spoken language'],
 '普通话':['中国語（普通話）','Mandarin'],
 '英语':['英語','English'],
 '日语':['日本語','Japanese'],
 '上传本节课课件（可选，PPTX）':['授業資料（任意、PPTX）','Class slides (optional, PPTX)'],
 '教师密钥':['教員アクセスキー','Teacher access key'],
 'AI 语音识别':['AI 音声認識','AI speech recognition'],
 '教师端千问 API Key':['教員用 Qwen API キー','Teacher Qwen API key'],
 '填写教师端专用密钥':['教員用 API キーを入力','Enter your teacher API key'],
 '新加坡百炼业务空间 ID':['Model Studio ワークスペース ID（シンガポール）','Model Studio workspace ID (Singapore)'],
 '正在分析课件并连接千问…':['資料を分析して Qwen に接続しています…','Analyzing slides and connecting to Qwen…'],
 '语音接口':['音声サービス','Speech endpoint'],
 '百炼中国站':['Model Studio 中国版','Model Studio China'],
 'QwenCloud（新加坡）':['QwenCloud（シンガポール）','QwenCloud (Singapore)'],
 '百炼国际站':['Model Studio 国際版','Model Studio International'],
 '语音识别模型':['音声認識モデル','Speech recognition model'],
 '测试 AI 连接':['AI 接続をテスト','Test AI connection'],
 '请在课堂服务器配置教师端千问语音密钥。':['授業サーバーに教員用の Qwen API キーを設定してください。','Set the teacher Qwen API key on the classroom server.'],
 '课堂模式':['授業モード','Class mode'],
 '双标签演示 · 简易知识提取':['2 タブデモ · 簡易キーワード抽出','Two-tab demo · Basic keyword extraction'],
 '联网测试 · 浏览器识别':['接続テスト · ブラウザー認識','Network test · Browser recognition'],
 '正式课堂 · 千问 AI 识别':['授業 · Qwen AI 音声認識','Class · Qwen AI recognition'],
 '开始课堂':['授業を開始','Start class'],
 '下课结算':['授業を終了','End class'],
 '导出转录 MD':['文字起こしを MD で出力','Export transcript (.md)'],
 '准备就绪':['準備完了','Ready'],
 '课堂字幕':['授業字幕','Live captions'],
 '打开学生课堂':['学生用の授業を開く','Open student classroom'],
 '复制加入链接':['参加リンクをコピー','Copy join link'],
 '链接已复制':['リンクをコピーしました','Link copied'],
 '请从链接菜单复制':['リンクのメニューからコピーしてください','Copy the link from its menu'],
 '课堂码':['授業コード','Class code'],
 '同一浏览器的双标签演示':['同じブラウザーでの 2 タブデモ','Two tabs in the same browser'],
 '本机试用':['このコンピューターで試用','Local preview'],
 '正在结算':['処理中','Processing'],
 '静默':['無音','No speech'],
 '已结算':['処理済み','Processed'],
 '学生反馈':['学生の反応','Student feedback'],
 '没听懂':['理解できなかった','I didn’t understand'],
 '正在连接千问…':['Qwen に接続しています…','Connecting to Qwen…'],
 '千问已接受识别会话':['Qwen が認識セッションを受け付けました','Qwen accepted the recognition session'],
 '正在读取课件…':['資料を読み込んでいます…','Reading slides…'],
 '已读取 {n} 页':['{n} ページ読み込み済み','{n} slides loaded'],
 '课堂服务连接失败':['授業サービスに接続できません','Could not connect to the classroom server'],
 '请使用支持浏览器语音识别的 Chrome 或 Edge':['音声認識に対応した Chrome または Edge を使用してください','Use Chrome or Edge with browser speech recognition'],
 '浏览器语音识别中断':['ブラウザーの音声認識が中断しました','Browser speech recognition interrupted'],
 '网络积压，正在结束课堂':['通信の遅延により授業を終了します','Ending class because of a network backlog'],
 '浏览器无法提供 16 kHz 音频':['ブラウザーが 16 kHz の音声を取得できません','Browser could not capture 16 kHz audio'],
 '浏览器语音识别不可用':['ブラウザーの音声認識を利用できません','Browser speech recognition unavailable'],
 '浏览器不支持双标签演示':['ブラウザーは 2 タブデモに対応していません','This browser does not support the two-tab demo'],
 '千问正在转录':['Qwen で文字起こし中','Qwen is transcribing'],
 '浏览器正在转录':['ブラウザーで文字起こし中','Browser is transcribing'],
 '课堂已结束，可以导出 MD。':['授業が終了しました。MD を出力できます。','Class ended. The transcript is ready to export.'],
 '采集时长':['収録時間','Capture time'],
 '语音识别':['音声認識','Speech recognition'],
 '课堂同步':['授業の同期','Classroom sync'],
 '最近转录':['最新の字幕','Latest caption'],
 '暂无字幕':['字幕はまだありません','No captions yet'],
 '采集设置':['収録設定','Capture settings'],
 'PCM WAV · 16 kHz · 单声道 · ≤ 30 秒':['PCM WAV · 16 kHz · モノラル · 30秒以下','PCM WAV · 16 kHz · mono · up to 30 sec'],
 '转录中':['文字起こし中','Transcribing'],
 '已暂停':['一時停止中','Paused'],
 '已断开':['切断','Disconnected'],
 '已结束':['終了','Ended'],
 '待机':['待機中','Standby'],
 '未配置':['未設定','Not configured'],
 '课堂服务未配置':['授業サーバーが未設定です','Classroom server not configured'],
 '连接中':['接続中','Connecting'],
 '已同步':['同期済み','Synced'],
 '重连中':['再接続中','Reconnecting'],
 '教师端千问 API Key':['教員用 Qwen API キー','Teacher Qwen API key'],
 '新加坡百炼业务空间 ID':['シンガポールのワークスペース ID','Singapore workspace ID'],
 '未接入':['未接続','Not connected'],
 '测试麦克风':['マイクをテスト','Test microphone'],
 '结束麦克风测试':['マイクテストを終了','Stop microphone test'],
 '请说话，查看麦克风波形。':['話して波形を確認してください。','Speak and check the microphone waveform.']
};
export function setupTeacherLanguage() {
 const picker=document.getElementById('uiLanguage');
 const nodes=[...document.querySelectorAll('header strong,header a,main h1,label:not(:has(input)),legend,select:not(#uiLanguage) option,button,#transcriptTitle,[data-i18n]')];
 const originals=nodes.map(node=>[node,node.textContent]);
 const placeholders=[...document.querySelectorAll('[placeholder]')].map(node=>[node,node.placeholder]);
 const status=new Map();
 const title=document.title;
 try{picker.value=localStorage.getItem('amlinkTeacherLanguage')||'zh-CN';}catch{}
 if(!picker.value)picker.value='zh-CN';
 const t=message=>translations[message]?.[picker.value==='ja-JP'?0:picker.value==='en'?1:-1]||message;
 const apply=()=>{
  document.documentElement.lang=picker.value;
  document.title=t(title);
  for(const [node,value] of originals)node.textContent=t(value);
  for(const [node,value] of placeholders)node.placeholder=t(value);
  for(const [id,render] of status)document.getElementById(id).textContent=render();
 };
 const set=(id,message)=>{const render=typeof message==='function'?message:()=>t(message);status.set(id,render);document.getElementById(id).textContent=render();};
 picker.onchange=()=>{try{localStorage.setItem('amlinkTeacherLanguage',picker.value);}catch{}apply();};
 apply();
 set('status','准备就绪');
 return {t,set};
}
