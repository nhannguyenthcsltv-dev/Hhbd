// Detect separated voice pulses locally. The pose gate supplies context, so
// Vietnamese accents and a speech service's vocabulary do not affect casting.
export class PulseGate {
  floor=.003; phase='quiet'; since=0; quietAt=null;
  update(level,now,armed){
    if(!armed){
      this.floor+=.04*(Math.min(level,.042)-this.floor);
      this.phase='quiet';this.quietAt=null;return false;
    }
    const high=Math.max(.0045,this.floor*2.1+.0015),low=high*.64;
    if(this.phase==='latched'){
      if(level<low){this.quietAt??=now;if(now-this.quietAt>=120)this.phase='quiet'}
      else this.quietAt=null;
      return false;
    }
    if(level<high){this.phase='quiet';return false}
    if(this.phase==='quiet'){this.phase='rising';this.since=now;return false}
    if(now-this.since<70)return false;
    this.phase='latched';this.quietAt=null;return true;
  }
}

export class PulseMic {
  gate=new PulseGate(); closed=false;
  async start(onLevel){
    const Audio=window.AudioContext||window.webkitAudioContext;
    if(!Audio||!navigator.mediaDevices?.getUserMedia)throw Error('unsupported');
    this.context=new Audio();
    await this.context.resume();
    if(this.closed)return;
    const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
    if(this.closed){stream.getTracks().forEach(t=>t.stop());return}
    this.stream=stream;
    const hp=this.context.createBiquadFilter(),lp=this.context.createBiquadFilter();
    hp.type='highpass';hp.frequency.value=150;lp.type='lowpass';lp.frequency.value=2800;
    this.analyser=this.context.createAnalyser();this.analyser.fftSize=2048;
    this.samples=new Float32Array(this.analyser.fftSize);
    this.context.createMediaStreamSource(stream).connect(hp).connect(lp).connect(this.analyser);
    if(this.context.audioWorklet){
      try{
        await this.context.audioWorklet.addModule(new URL('./voice-level.js',import.meta.url));
        if(this.closed)return;
        this.worklet=new AudioWorkletNode(this.context,'voice-level');
        const silent=this.context.createGain();silent.gain.value=0;
        lp.connect(this.worklet).connect(silent).connect(this.context.destination);
        this.worklet.port.onmessage=({data})=>{if(!this.closed)onLevel(data[0],data[1])};
      }catch{/* Use the analyser when the browser cannot start an audio worklet. */}
    }
  }
  pulse(now,armed){
    if(!this.analyser||this.closed||this.worklet)return false;
    this.analyser.getFloatTimeDomainData(this.samples);
    let power=0;for(const v of this.samples)power+=v*v;
    return this.gate.update(Math.sqrt(power/this.samples.length),now,armed);
  }
  close(){
    this.closed=true;
    this.worklet?.port.close();
    this.stream?.getTracks().forEach(t=>t.stop());
    if(this.context&&this.context.state!=='closed')this.context.close().catch(()=>{});
  }
}
