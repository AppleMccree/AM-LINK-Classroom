class ClassroomPcm extends AudioWorkletProcessor {
  constructor(){
    super();
    this.buffer=new Int16Array(1600);
    this.offset=0;
    this.level=0;
  }
  process(inputs){
    const channel=inputs[0]?.[0];
    if(!channel)return true;
    for(const sample of channel){
      this.level=Math.max(this.level,Math.abs(sample));
      this.buffer[this.offset++]=Math.max(-32768,Math.min(32767,Math.round(sample*32768)));
      if(this.offset===this.buffer.length){
        this.port.postMessage({pcm:this.buffer.buffer,level:this.level},[this.buffer.buffer]);
        this.level=0;
        this.buffer=new Int16Array(1600);
        this.offset=0;
      }
    }
    return true;
  }
}
registerProcessor('classroom-pcm',ClassroomPcm);
