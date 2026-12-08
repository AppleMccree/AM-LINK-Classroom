export function isLiveClass(session) {
  return session?.desktopStreaming === true && session?.liveEnded !== true;
}

export function classroomStatus(session, {playing = false, at = 0} = {}) {
  if (isLiveClass(session)) {
    const states = {
      running: '直播 · 正在上课',
      paused: '直播 · 教师已暂停',
      interrupted: '直播 · 语音连接中断',
      connecting: '直播 · 正在连接',
      reconnecting: '直播 · 正在重连'
    };
    return states[session.liveStatus] || '直播 · 等待老师讲解';
  }
  if (session?.liveEnded && at >= session.durationMs) {
    return session.summary ? '课堂已结束 · 课后整理已完成' : '课堂已结束 · 可回放';
  }
  return '课堂回放 · ' + (playing ? '播放中' : at >= session.durationMs ? '已到结尾' : '已暂停');
}

export function appendClassroomEvent(state, event) {
  if (event.type === 'SUBTITLE_PARTIAL') {
    state.draft = event.sentence.text;
    state.elapsedMs = Math.max(state.elapsedMs, event.sentence.endMs || event.sentence.startMs);
  }
  if (event.type === 'SUBTITLE_FINAL') {
    if (!state.segments.some(segment => segment.id === event.sentence.id)) {
      const sentence = event.sentence;
      const endMs = Math.max(sentence.startMs + 1, sentence.endMs || sentence.startMs + 1);
      state.segments.push({...sentence, endMs});
      state.elapsedMs = Math.max(state.elapsedMs, endMs);
    }
    state.draft = '';
  }
  if (event.type === 'CONNECTION_STATE' && event.status) state.status = event.status;
  if (event.type === 'ROOM_STATE') {
    state.status = event.status;
    state.isLectureEnded = event.status === 'ended';
    state.draft = '';
  }
  if (event.type === 'SLIDES_UPDATED') state.slides = event.slides;
  if (event.type === 'COURSE_SUMMARY') state.summary = event.summary;
  if (event.type === 'SLIDE_CHANGED') state.slidePage = event.page;
  if (event.type === 'KNOWLEDGE_SETTLED') {
    if (!state.settledBatches.some(batch => (batch.batchId||String(batch.endMs)) === (event.batchId||String(event.endMs)))) {
      state.settledBatches.push(event);
      const known = new Set(state.events.map(item => item.id));
      state.events.push(...event.events.filter(item => !known.has(item.id)));
    }
  }
}
