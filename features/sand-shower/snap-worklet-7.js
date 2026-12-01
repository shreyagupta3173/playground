// Runs on the audio thread, so no snap is missed between screen frames.
import { SnapListener } from './snap-sound-7.js';

class SnapProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.listener = new SnapListener(sampleRate);
    this.blocks = 0;
    this.port.onmessage = (e) => (this.listener.sensitivity = e.data.sensitivity);
  }

  process(inputs) {
    const samples = inputs[0]?.[0];
    if (!samples) return true;
    if (this.listener.feed(samples)) this.port.postMessage({ snap: true });
    if (++this.blocks % 24 === 0) this.port.postMessage({ level: this.listener.level });
    return true;
  }
}

registerProcessor('snap-listener', SnapProcessor);
