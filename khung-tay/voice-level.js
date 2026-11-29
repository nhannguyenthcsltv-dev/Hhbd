// Send 20 ms envelopes instead of audio samples to the page. This continues
// measuring short syllables while the main thread is estimating hand poses.
class VoiceLevel extends AudioWorkletProcessor {
  count=0; energy=0;
  process(inputs){
    const input=inputs[0]?.[0];
    if(!input)return true;
    for(const v of input)this.energy+=v*v;
    this.count+=input.length;
    if(this.count>=sampleRate*.02){
      this.port.postMessage([Math.sqrt(this.energy/this.count),currentTime*1000]);
      this.count=0;this.energy=0;
    }
    return true;
  }
}
registerProcessor('voice-level',VoiceLevel);
